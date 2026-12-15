// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * The image collection through the REST routes the app serves, on a real
 * Postgres and with `MEDIA_DIR` set to a temporary folder. Runs where a
 * database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

const handlers = { DELETE: REST_DELETE, GET: REST_GET, PATCH: REST_PATCH, POST: REST_POST }
const roles = ['visitor', 'learner', 'suspended editor', 'editor', 'admin'] as const
type Role = (typeof roles)[number]

const picture = () => sharp({ create: { background: '#c33', channels: 3, height: 4, width: 6 } })

describe.skipIf(!url)('images over REST (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let root: string
  let directory: string
  let png: Buffer
  const tokens: Partial<Record<Role, string>> = {}
  const mediaDirBefore = process.env.MEDIA_DIR

  async function call(method: keyof typeof handlers, route: string, as: Role, body?: FormData) {
    const config = (await import('../../../payload.config')).default
    const token = tokens[as]
    const request = new Request(`http://localhost/api/${route}`, {
      body,
      headers: token ? { Authorization: `JWT ${token}` } : {},
      method,
    })
    return handlers[method](config)(request, { params: Promise.resolve({ slug: route.split('/') }) })
  }

  function form(data: Record<string, unknown>, file?: { bytes: Buffer; name: string; type?: string }) {
    const body = new FormData()
    body.set('_payload', JSON.stringify(data))
    if (file) body.set('file', new File([new Uint8Array(file.bytes)], file.name, { type: file.type ?? 'image/png' }))
    return body
  }

  const upload = (as: Role, file: { bytes: Buffer; name: string; type?: string }, data: Record<string, unknown> = {}) =>
    call('POST', 'media', as, form({ alt: 'A red field', ...data }, file))

  async function signIn(role: Role, data: { accountStatus: 'active' | 'suspended'; role: 'admin' | 'editor' | 'learner' }) {
    const email = `${role.replace(' ', '-')}@example.com`
    const password = 'a-long-enough-password'
    const user = await payload.create({
      collection: 'users',
      // Without the seed's mark every new account is a learner.
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { ...data, accountStatus: 'active', displayName: role, email, password, supportMode: 'en', uiLocale: 'en' },
      overrideAccess: true,
    })
    const { token } = await payload.login({ collection: 'users', data: { email, password } })
    // Suspended while signed in: the session is still there.
    if (data.accountStatus === 'suspended') {
      await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id: user.id, overrideAccess: true })
    }
    tokens[role] = token
  }

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'vashabid-media-'))
    directory = path.join(root, 'not-yet-there', 'images')
    process.env.MEDIA_DIR = directory
    ;({ close, payload } = await realPayload('media96'))
    png = await picture().png().toBuffer()
    const system = { accountStatus: 'active' } as const
    await signIn('learner', { ...system, role: 'learner' })
    await signIn('suspended editor', { accountStatus: 'suspended', role: 'editor' })
    await signIn('editor', { ...system, role: 'editor' })
    await signIn('admin', { ...system, role: 'admin' })
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    if (root) await rm(root, { force: true, recursive: true })
  })

  test('an upload is written to MEDIA_DIR, made when missing, and served from it to visitors', async () => {
    const response = await upload('admin', { bytes: png, name: 'red-field.png' })

    expect(response.status).toBe(201)
    const { doc } = await response.json()
    expect(await readdir(directory)).toContain(doc.filename)
    expect(await readFile(path.join(directory, doc.filename))).toEqual(png)

    const served = await call('GET', `media/file/${doc.filename}`, 'visitor')
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/png')
    expect(Buffer.from(await served.arrayBuffer())).toEqual(png)
  })

  describe('who may write images', () => {
    let image: number

    beforeAll(async () => {
      const doc = await payload.create({
        collection: 'media',
        data: { alt: 'Stored' },
        file: { data: png, mimetype: 'image/png', name: 'stored.png', size: png.length },
        overrideAccess: true,
      })
      image = doc.id
    })

    const stored = (id: number) =>
      payload.findByID({ collection: 'media', disableErrors: true, id, overrideAccess: true })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['suspended editor', 403],
      ['editor', 201],
      ['admin', 201],
    ] as const)('create: %s gets %i', async (role, status) => {
      const before = await payload.count({ collection: 'media', overrideAccess: true })
      const response = await upload(role, { bytes: png, name: 'new.png' })
      const after = await payload.count({ collection: 'media', overrideAccess: true })

      expect(response.status).toBe(status)
      expect(after.totalDocs - before.totalDocs).toBe(status === 201 ? 1 : 0)
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['suspended editor', 403],
      ['editor', 200],
      ['admin', 200],
    ] as const)('update: %s gets %i', async (role, status) => {
      const response = await call('PATCH', `media/${image}`, role, form({ alt: `Changed by ${role}` }))

      expect(response.status).toBe(status)
      const { alt } = (await stored(image))!
      if (status === 200) expect(alt).toBe(`Changed by ${role}`)
      else expect(alt).not.toBe(`Changed by ${role}`)
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['suspended editor', 403],
      ['editor', 403],
      ['admin', 200],
    ] as const)('delete: %s gets %i', async (role, status) => {
      const { filename, id } = (await (await upload('admin', { bytes: png, name: 'doomed.png' })).json()).doc
      const response = await call('DELETE', `media/${id}`, role)

      expect(response.status).toBe(status)
      if (status === 200) {
        expect(await stored(id)).toBeNull()
        expect(await readdir(directory)).not.toContain(filename)
      } else {
        expect(await stored(id)).toMatchObject({ id })
        expect(await readdir(directory)).toContain(filename)
      }
    })

    test.each(roles)('read: %s sees every image', async (role) => {
      const response = await call('GET', `media/${image}`, role)

      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ filename: 'stored.png', id: image })
    })
  })

  describe('which files are accepted', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="4"><script>alert(1)</script></svg>'
    const html = '<!doctype html><title>Page</title><script>alert(1)</script>'

    /** The message on the file field, where the admin shows it. */
    async function refusal(response: Response) {
      const body = await response.json()
      return { field: body.errors?.[0]?.data?.errors?.[0], status: response.status }
    }

    test.each([
      ['JPEG', 'photo.jpg', 'image/jpeg', () => picture().jpeg().toBuffer()],
      ['PNG', 'drawing.png', 'image/png', () => picture().png().toBuffer()],
      ['WebP', 'photo-small.webp', 'image/webp', () => picture().webp().toBuffer()],
      ['AVIF', 'photo-smaller.avif', 'image/avif', () => picture().avif().toBuffer()],
    ] as const)('a %s is stored', async (_, name, type, bytes) => {
      const response = await upload('editor', { bytes: await bytes(), name, type })

      expect(response.status).toBe(201)
      expect((await response.json()).doc).toMatchObject({ filename: name, height: 4, mimeType: type, width: 6 })
      const served = await call('GET', `media/file/${name}`, 'visitor')
      expect(served.headers.get('content-type')).toBe(type)
    })

    test.each([
      ['an SVG', 'icon.svg', 'image/svg+xml', svg],
      ['an SVG named .png', 'icon.png', 'image/png', svg],
      ['an SVG with an XML declaration named .png', 'icon.png', 'image/png', `<?xml version="1.0"?>${svg}`],
      ['an HTML page named .jpg', 'page.jpg', 'image/jpeg', html],
      ['a GIF named .webp', 'moving.webp', 'image/webp', 'GIF89a\x01\x00\x01\x00\x00\x00\x00;'],
      ['an empty file', 'empty.png', 'image/png', ''],
    ])('%s is refused', async (_, name, type, content) => {
      const before = await readdir(directory)

      const response = await upload('editor', { bytes: Buffer.from(content, 'latin1'), name, type })

      expect(await refusal(response)).toEqual({
        field: expect.objectContaining({ message: 'Only JPEG, PNG, WebP and AVIF images are accepted.', path: 'file' }),
        status: 400,
      })
      expect(await readdir(directory)).toEqual(before)
    })

    test.each([
      ['a PNG named and declared as a page', 'field.html', 'text/html', 'field.png'],
      ['a PNG without an extension', 'plain-field', 'application/octet-stream', 'plain-field.png'],
      ['a PNG with its extension in capitals', 'CAMERA.PNG', 'image/png', 'CAMERA.PNG'],
    ])('%s is stored under the name and type of its content', async (_, name, type, filename) => {
      const response = await upload('editor', { bytes: png, name, type })

      expect(response.status).toBe(201)
      expect((await response.json()).doc).toMatchObject({ filename, height: 4, mimeType: 'image/png', width: 6 })
    })

    /** The PNG padded after its end to a size in bytes; image readers ignore the padding. */
    const pngOf = (size: number) => Buffer.concat([png, Buffer.alloc(size - png.length)])
    const fiveMegabytes = 5 * 1024 * 1024
    const tooLarge = {
      field: expect.objectContaining({ message: 'Images can be up to 5 MB.', path: 'file' }),
      status: 400,
    }

    test('a file of exactly 5 MB is stored whole', async () => {
      const response = await upload('editor', { bytes: pngOf(fiveMegabytes), name: 'large.png' })

      expect(response.status).toBe(201)
      expect(await readFile(path.join(directory, 'large.png'))).toHaveLength(fiveMegabytes)
    })

    test('a file over 5 MB is refused, not cut', async () => {
      const response = await upload('editor', { bytes: pngOf(fiveMegabytes + 1), name: 'too-large.png' })

      expect(await refusal(response)).toEqual(tooLarge)
      expect(await readdir(directory)).not.toContain('too-large.png')
    })

    test('replacing the file of an image follows the same rules', async () => {
      const { filename, id } = (await (await upload('editor', { bytes: png, name: 'replaced.png' })).json()).doc

      const large = await call('PATCH', `media/${id}`, 'editor', form({}, { bytes: pngOf(fiveMegabytes + 1), name: 'b.png' }))
      expect(await refusal(large)).toEqual(tooLarge)
      const page = await call('PATCH', `media/${id}`, 'editor', form({}, { bytes: Buffer.from(html), name: 'c.png' }))
      expect((await refusal(page)).status).toBe(400)

      expect(await payload.findByID({ collection: 'media', id, overrideAccess: true })).toMatchObject({ filename })
      expect(await readFile(path.join(directory, filename))).toEqual(png)
    })

    test('a link in place of a file is refused: the server fetches nothing', async () => {
      const response = await call(
        'POST',
        'media',
        'editor',
        form({ alt: 'Elsewhere', filename: 'elsewhere.png', url: 'https://images.example/elsewhere.png' }),
      )

      expect(await refusal(response)).toEqual({
        field: expect.objectContaining({ message: 'Upload the image file itself, not a link to it.', path: 'file' }),
        status: 400,
      })
    })
  })

  describe('source and license', () => {
    const source = {
      attribution: 'Maria Beispiel, Wikimedia Commons',
      licenseName: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Red_field.png',
    }

    test('an editor records them and visitors can read them', async () => {
      const { id } = (await (await upload('editor', { bytes: png, name: 'licensed.png' }, { source })).json()).doc

      expect(await (await call('GET', `media/${id}`, 'visitor')).json()).toMatchObject({ source })
    })

    test('an image can be stored without a license', async () => {
      expect((await upload('editor', { bytes: png, name: 'unlicensed.png' })).status).toBe(201)
    })
  })
})
