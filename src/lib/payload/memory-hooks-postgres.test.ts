// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/**
 * Editors' memory hooks, the gender images and the license of the images
 * both use (#86), through the REST routes the app serves, on a real
 * Postgres. Runs where a database server is configured (CI has one; locally
 * `.env.local`); the database is its own and dropped after.
 */
const url = process.env.DATABASE_URL

type Role = 'admin' | 'editor' | 'learner' | 'visitor'

describe.skipIf(!url)("editors' memory hooks and gender images over REST (real Postgres)", () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let directory: string
  let picture: Buffer
  const mediaDirBefore = process.env.MEDIA_DIR
  const accounts = {} as Record<Exclude<Role, 'visitor'>, ApiAccount>
  const as = (role: Role) => (role === 'visitor' ? null : accounts[role])
  let made = 0

  async function newWord(): Promise<number> {
    made += 1
    const { id } = await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: 'beach' }] },
        headword: `Strand ${made}`,
        lemma: `Strand ${made}`,
        slug: `strand-${made}`,
        wordType: 'noun',
      } as never,
      overrideAccess: true,
    })
    return Number(id)
  }

  async function newImage(licenseName?: string): Promise<{ filename: string; id: number }> {
    made += 1
    const image = await payload.create({
      collection: 'media',
      data: { alt: 'A long beach', source: { licenseName } },
      file: { data: picture, mimetype: 'image/png', name: `beach-${made}.png`, size: picture.length },
      overrideAccess: true,
    })
    return { filename: image.filename!, id: image.id }
  }

  const english = { keyword: 'strand', scene: 'A strand of seaweed lies on the beach.' }

  /** An editors' hook an admin published, on a word of its own. */
  async function publishedHook(data: Record<string, unknown> = {}): Promise<number> {
    const response = await api.call('POST', 'memory-hooks?depth=0', accounts.admin, {
      _status: 'published',
      english,
      word: await newWord(),
      ...data,
    })
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    return response.body.doc.id
  }

  const stored = (id: number) =>
    payload.findByID({ collection: 'memory-hooks', depth: 0, disableErrors: true, id, overrideAccess: true })
  const licenseOf = async (id: number) =>
    (await payload.findByID({ collection: 'media', id, overrideAccess: true })).source?.licenseName

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'vashabid-hooks-'))
    process.env.MEDIA_DIR = directory
    picture = await sharp({ create: { background: '#c33', channels: 3, height: 4, width: 6 } }).png().toBuffer()
    ;({ close, payload } = await realPayload('hooks86e'))
    api = restApi(payload)
    accounts.learner = await api.account('learner', 'learner')
    accounts.editor = await api.account('editor', 'editor')
    accounts.admin = await api.account('admin', 'admin')
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    if (directory) await rm(directory, { force: true, recursive: true })
  }, 60_000)

  describe("who reads and writes editors' hooks", () => {
    test.each([
      ['visitor', 200, 404],
      ['learner', 200, 404],
      ['editor', 200, 200],
      ['admin', 200, 200],
    ] as const)('read: %s gets %i for a published hook and %i for a draft', async (role, published, draft) => {
      const id = await publishedHook()
      const draftHook = await api.call('POST', 'memory-hooks?draft=true', accounts.editor, { english, word: await newWord() })
      expect(draftHook.status).toBe(201)

      expect((await api.call('GET', `memory-hooks/${id}`, as(role))).status).toBe(published)
      expect((await api.call('GET', `memory-hooks/${draftHook.body.doc.id}`, as(role))).status).toBe(draft)
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['editor', 200],
      ['admin', 200],
    ] as const)('versions: %s gets %i', async (role, status) => {
      await publishedHook()

      expect((await api.call('GET', 'memory-hooks/versions', as(role))).status).toBe(status)
    })

    test.each([
      ['visitor', 403, 403],
      ['learner', 403, 403],
      ['editor', 201, 403],
      ['admin', 201, 201],
    ] as const)('create: %s gets %i for a draft and %i to publish', async (role, draft, publish) => {
      const word = await newWord()

      expect((await api.call('POST', 'memory-hooks?draft=true', as(role), { english, word })).status).toBe(draft)
      const published = { _status: 'published', english, word: await newWord() }
      expect((await api.call('POST', 'memory-hooks', as(role), published)).status).toBe(publish)
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['editor', 200],
      ['admin', 200],
    ] as const)('update: %s gets %i for a draft; the published hook stays', async (role, status) => {
      const id = await publishedHook()

      const response = await api.call('PATCH', `memory-hooks/${id}?draft=true`, as(role), { english: { keyword: 'stranded' } })

      expect(response.status).toBe(status)
      expect(await stored(id)).toMatchObject({ _status: 'published', english })
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['editor', 403],
      ['admin', 200],
    ] as const)('delete: %s gets %i', async (role, status) => {
      const id = await publishedHook()

      expect((await api.call('DELETE', `memory-hooks/${id}`, as(role))).status).toBe(status)
      expect(await stored(id)).toEqual(status === 200 ? null : expect.objectContaining({ id }))
    })
  })

  test('a word has one editors’ hook; deleting the word deletes it', async () => {
    const word = await newWord()
    const id = await publishedHook({ word })

    expect((await api.call('POST', 'memory-hooks', accounts.admin, { _status: 'published', english, word })).status).toBe(400)

    expect((await api.call('DELETE', `words/${word}`, accounts.admin)).status).toBe(200)
    expect(await stored(id)).toBeNull()
  })

  test('a Bangla hook is hidden from visitors and learners until it is marked reviewed', async () => {
    const bangla = { keyword: 'স্ট্র্যান্ড', scene: 'সৈকতে পড়ে থাকা শৈবালের একটি স্ট্র্যান্ড।' }
    const id = await publishedHook({ bangla })
    const banglaFor = async (role: Role) => (await api.call('GET', `memory-hooks/${id}`, as(role))).body.bangla

    expect(await banglaFor('visitor')).toBeUndefined()
    expect(await banglaFor('learner')).toBeUndefined()
    expect(await banglaFor('editor')).toMatchObject(bangla)

    await api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { review: { banglaReviewed: true } })

    expect(await banglaFor('visitor')).toMatchObject(bangla)
    expect(await banglaFor('learner')).toMatchObject(bangla)
  })

  describe('publishing a hook', () => {
    const refusal = (response: { body: unknown; status: number }) => ({
      status: response.status,
      text: JSON.stringify(response.body),
    })

    test('needs a keyword in one language, and one for every scene', async () => {
      const publish = async (data: Record<string, unknown>) =>
        refusal(await api.call('POST', 'memory-hooks', accounts.admin, { _status: 'published', word: await newWord(), ...data }))

      expect(await publish({ english: { keyword: '  ' } })).toMatchObject({
        status: 400,
        text: expect.stringContaining('Write a keyword in English or Bangla before publishing.'),
      })
      expect(await publish({ bangla: { scene: 'একটি দৃশ্য' }, english })).toMatchObject({
        status: 400,
        text: expect.stringContaining('Write the Bangla keyword this scene belongs to before publishing.'),
      })
      expect((await publish({ bangla: { keyword: 'স্ট্র্যান্ড' } })).status).toBe(201)
    })

    test('is refused while its image has no license name, naming the image; a draft is not', async () => {
      const image = await newImage()
      const word = await newWord()
      const message = `The image “A long beach” (${image.filename}) has no license name.`

      const draft = await api.call('POST', 'memory-hooks?draft=true', accounts.editor, { english, image: image.id, word })
      expect(draft.status).toBe(201)
      const id = draft.body.doc.id

      for (const attempt of [
        api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { _status: 'published' }),
        api.call('PATCH', `memory-hooks/${id}?draft=true`, accounts.admin, { _status: 'published' }),
        api.call('POST', 'memory-hooks', accounts.admin, { _status: 'published', english, image: image.id, word: await newWord() }),
      ]) {
        expect(refusal(await attempt)).toMatchObject({ status: 400, text: expect.stringContaining(message) })
      }
      expect(await stored(id)).toMatchObject({ _status: 'draft' })

      await api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName: 'CC0 1.0' } })
      expect((await api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { _status: 'published' })).status).toBe(200)
    })

    test('a published hook can be unpublished, whatever is wrong with it', async () => {
      const id = await publishedHook()

      expect((await api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { _status: 'draft', english: { keyword: '' } })).status).toBe(200)
      expect(await stored(id)).toMatchObject({ _status: 'draft' })
    })

    test('restoring a published version checks the license again', async () => {
      const image = await newImage('CC0 1.0')
      const id = await publishedHook({ image: image.id })
      const { body } = await api.call('GET', `memory-hooks/versions?where[parent][equals]=${id}&depth=0`, accounts.admin)
      await api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { image: null })
      expect((await api.call('PATCH', `media/${image.id}`, accounts.admin, { source: { licenseName: '' } })).status).toBe(200)

      const versions = async () =>
        (await payload.findVersions({ collection: 'memory-hooks', depth: 0, overrideAccess: true, where: { parent: { equals: id } } })).docs
      const [hookBefore, versionsBefore] = [await stored(id), await versions()]

      const restored = await api.call('POST', `memory-hooks/versions/${body.docs[0].id}`, accounts.admin)
      expect(refusal(restored)).toMatchObject({ status: 400, text: expect.stringContaining(image.filename) })
      expect(await stored(id)).toEqual(hookBefore)
      expect(await versions()).toEqual(versionsBefore)
      expect((await api.call('POST', `memory-hooks/versions/${body.docs[0].id}?draft=true`, accounts.admin)).status).toBe(200)
      expect((await stored(id))!.image).toBeNull()

      await api.call('PATCH', `media/${image.id}`, accounts.admin, { source: { licenseName: 'CC0 1.0' } })
      expect((await api.call('POST', `memory-hooks/versions/${body.docs[0].id}`, accounts.admin)).status).toBe(200)
      expect(await stored(id)).toMatchObject({ _status: 'published', image: image.id })
    })
  })

  describe("an image's license name", () => {
    test.each([
      ['emptied', { source: { licenseName: '' } }],
      ['blank', { source: { licenseName: '  ' } }],
      ['removed', { source: { licenseName: null } }],
    ])('cannot be %s while a published hook uses the image', async (_, data) => {
      const image = await newImage('CC BY 4.0')
      const id = await publishedHook({ image: image.id })
      // A draft without the image is pending: the published hook still shows it.
      await api.call('PATCH', `memory-hooks/${id}?draft=true`, accounts.editor, { image: null })

      const response = await api.call('PATCH', `media/${image.id}`, accounts.editor, data)

      expect(response.status).toBe(400)
      expect(JSON.stringify(response.body)).toContain('A published memory hook shows this image')
      expect(await licenseOf(image.id)).toBe('CC BY 4.0')
    })

    test('stays when the whole source is sent as null', async () => {
      const image = await newImage('CC BY 4.0')
      await publishedHook({ image: image.id })

      // Payload itself fails on a group sent as null: nothing is written.
      expect((await api.call('PATCH', `media/${image.id}`, accounts.editor, { source: null })).status).toBeGreaterThanOrEqual(400)
      expect(await licenseOf(image.id)).toBe('CC BY 4.0')
    })

    test('can change, and can be emptied while only a draft uses the image', async () => {
      const image = await newImage('CC BY 4.0')
      const id = await publishedHook({ image: image.id })
      const patch = (licenseName: string) =>
        api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName } })

      expect((await patch('CC BY-SA 4.0')).status).toBe(200)
      expect((await api.call('PATCH', `media/${image.id}`, accounts.editor, { alt: 'A beach' })).status).toBe(200)

      await api.call('PATCH', `memory-hooks/${id}`, accounts.admin, { _status: 'draft' })
      expect((await patch('')).status).toBe(200)
    })

    test('emptying it while a hook with the image is being published: never both', async () => {
      for (let round = 0; round < 8; round += 1) {
        const image = await newImage('CC BY 4.0')
        const word = await newWord()

        const [publish, empty] = await Promise.all([
          api.call('POST', 'memory-hooks?depth=0', accounts.admin, { _status: 'published', english, image: image.id, word }),
          api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName: '' } }),
        ])

        expect([publish.status, empty.status].sort()).toEqual(publish.status === 201 ? [201, 400] : [200, 400])
      }
    })
  })

  describe('gender images', () => {
    const route = 'globals/gender-images'

    test('start with the default scheme: a description per gender in both languages, no image', async () => {
      const { body, status } = await api.call('GET', route, null)

      expect(status).toBe(200)
      for (const [gender, word] of [['masculine', 'explodes'], ['feminine', 'freezes'], ['neuter', 'shatters']]) {
        expect(body[gender].image ?? null).toBeNull()
        expect(body[gender].english).toContain(word)
        expect(body[gender].bangla).toMatch(/[ঀ-৿]/)
      }
    })

    test.each([
      ['visitor', 403],
      ['learner', 403],
      ['editor', 200],
      ['admin', 200],
    ] as const)('update: %s gets %i', async (role, status) => {
      const english = `Changed by ${role}`
      const response = await api.call('POST', route, as(role), { masculine: { english } })

      expect(response.status).toBe(status)
      const { body } = await api.call('GET', route, null)
      expect(body.masculine.english === english).toBe(status === 200)
      expect(body.masculine.bangla).toMatch(/[ঀ-৿]/)
    })

    test('an image needs a license name, which it then keeps', async () => {
      const unlicensed = await newImage()
      const refused = await api.call('POST', route, accounts.editor, { feminine: { image: unlicensed.id } })
      expect(refused.status).toBe(400)
      expect(JSON.stringify(refused.body)).toContain(`The image “A long beach” (${unlicensed.filename}) has no license name.`)

      const image = await newImage('CC0 1.0')
      expect((await api.call('POST', route, accounts.editor, { feminine: { image: image.id } })).status).toBe(200)
      const emptied = await api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName: '' } })
      expect(emptied.status).toBe(400)
      expect(JSON.stringify(emptied.body)).toContain('The gender images show this image')

      expect((await api.call('POST', route, accounts.editor, { feminine: { image: null } })).status).toBe(200)
      expect((await api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName: '' } })).status).toBe(200)
    })

    describe('restoring a version', () => {
      const versions = async () =>
        (await payload.findGlobalVersions({ depth: 0, overrideAccess: true, pagination: false, slug: 'gender-images', sort: '-id' })).docs
      const scheme = () => payload.findGlobal({ depth: 0, overrideAccess: true, slug: 'gender-images' })

      /** A version with a licensed neuter image, which the global no longer shows. */
      async function formerVersion() {
        const image = await newImage('CC0 1.0')
        expect((await api.call('POST', route, accounts.editor, { neuter: { image: image.id } })).status).toBe(200)
        const [{ id }] = await versions()
        expect((await api.call('POST', route, accounts.editor, { neuter: { image: null } })).status).toBe(200)
        return { id, image }
      }
      const emptyLicense = (image: { id: number }) =>
        api.call('PATCH', `media/${image.id}`, accounts.editor, { source: { licenseName: '' } })

      test('is refused when its image has lost its license name, naming the image and writing nothing', async () => {
        const { id, image } = await formerVersion()
        expect((await emptyLicense(image)).status).toBe(200)
        const [schemeBefore, versionsBefore] = [await scheme(), await versions()]

        for (const restore of [`${route}/versions/${id}`, `${route}/versions/${id}?draft=true`]) {
          const refused = await api.call('POST', restore, accounts.editor)
          expect(refused.status).toBe(400)
          expect(JSON.stringify(refused.body)).toContain(`The image “A long beach” (${image.filename}) has no license name.`)
        }

        expect(await scheme()).toEqual(schemeBefore)
        expect(await versions()).toEqual(versionsBefore)
      })

      test('works while its images have a license name', async () => {
        const { id, image } = await formerVersion()

        expect((await api.call('POST', `${route}/versions/${id}`, accounts.editor)).status).toBe(200)

        expect((await scheme()).neuter.image).toBe(image.id)
      })

      test.each(['visitor', 'learner'] as const)('tells a %s nothing about its image', async (role) => {
        const { id, image } = await formerVersion()
        await emptyLicense(image)

        const refused = await api.call('POST', `${route}/versions/${id}`, as(role))

        expect(refused.status).toBe(403)
        expect(JSON.stringify(refused.body)).not.toContain(image.filename)
      })

      test('that does not exist is not found', async () => {
        expect((await api.call('POST', `${route}/versions/999999`, accounts.editor)).status).toBe(404)
      })

      test("while its image's license is being emptied: never both", async () => {
        for (let round = 0; round < 8; round += 1) {
          const { id, image } = await formerVersion()

          const [restore, empty] = await Promise.all([
            api.call('POST', `${route}/versions/${id}`, accounts.editor),
            emptyLicense(image),
          ])

          expect([restore.status, empty.status].sort()).toEqual([200, 400])
        }
      })
    })
  })
})
