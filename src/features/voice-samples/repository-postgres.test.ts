// @vitest-environment node
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'
import { VoiceSampleFiles } from './files'
import { VoiceSampleService } from './service'
import type { VoiceSampleStep } from './steps'
import { tone } from './test-support/tones'

/**
 * Voice samples (#133) on a real Postgres, with their files in a temporary
 * `MEDIA_DIR`. Runs where a database server is configured (CI has one;
 * locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('voice samples (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let root: string
  let service: VoiceSampleService
  let anna: TestAccount
  let ben: TestAccount
  let now = new Date()

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'vashabid-voice-'))
    vi.stubEnv('MEDIA_DIR', root)
    ;({ close, payload } = await realPayload('voice133'))
    const { PayloadVoiceSamples } = await import('./repository')
    service = new VoiceSampleService(new PayloadVoiceSamples(async () => payload), new VoiceSampleFiles(), () => now)
    anna = await createAccount(payload, 'Anna')
    ben = await createAccount(payload, 'Ben')
  }, 180_000)

  afterAll(async () => {
    await close?.()
    vi.unstubAllEnvs()
    await rm(root, { force: true, recursive: true })
  })

  beforeEach(async () => {
    now = new Date()
    await payload.db.deleteMany({ collection: 'voice-samples', where: { id: { exists: true } } })
    await rm(path.join(root, 'voice-samples'), { force: true, recursive: true })
  })

  const files = (): Promise<string[]> => readdir(path.join(root, 'voice-samples')).catch(() => [])
  const rows = async () => (await payload.find({ collection: 'voice-samples', depth: 0, overrideAccess: true, pagination: false, sort: 'id' })).docs
  async function send({ id }: TestAccount, step: VoiceSampleStep = 'read-aloud') {
    const result = await service.send(id, { agreed: true, agreedAt: now.toISOString(), bytes: tone('webm'), seconds: 61, step })
    if (result.kind !== 'sent') throw new Error(result.reason)
    return result.sample
  }

  test('are kept beside the images, one for each step, with the date of the agreement', async () => {
    await send(anna)
    await send(anna, 'weekend')
    const bens = await send(ben)
    const agreed = now
    now = new Date(now.getTime() + 60_000)
    const again = await send(anna)

    expect((await service.list(anna.id)).map(({ id, step }) => [id, step])).toEqual([
      [again.id, 'read-aloud'],
      [expect.any(Number), 'weekend'],
    ])
    expect((await service.list(ben.id)).map(({ id }) => id)).toEqual([bens.id])
    expect((await rows()).at(-1)).toMatchObject({
      agreedAt: agreed.toISOString(),
      bytes: 1652,
      learner: anna.id,
      seconds: 61,
      sentAt: now.toISOString(),
      step: 'read-aloud',
      type: 'audio/webm',
    })
    expect((await files()).sort()).toEqual((await rows()).map(({ file }) => file).sort())
  })

  test('sent twice at once leave one sample and one file', async () => {
    await Promise.all([send(anna), send(anna), send(anna)])
    expect(await service.list(anna.id)).toHaveLength(1)
    expect(await rows()).toHaveLength(1)
    expect(await files()).toHaveLength(1)
  })

  test('are deleted with their file, by the learner and after 30 days', async () => {
    const { id } = await send(anna)
    const old = await send(ben)
    expect(await service.delete(ben.id, id)).toBe('missing')
    expect(await service.delete(anna.id, id)).toBe('deleted')
    expect((await rows()).map((row) => row.id)).toEqual([old.id])
    expect(await files()).toHaveLength(1)

    now = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000 + 1000)
    await service.cleanUp()
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })

  test('whose file could not be removed are found again', async () => {
    const { id } = await send(anna)
    const stuck = vi.spyOn(VoiceSampleFiles.prototype, 'remove').mockResolvedValue(false)
    expect(await service.delete(anna.id, id)).toBe('pending')
    expect(await rows()).toMatchObject([{ deletedAt: now.toISOString(), id }])
    expect(await service.list(anna.id)).toEqual([])
    expect(await service.listen({ admin: true, id: 1 }, id)).toBeNull()

    stuck.mockRestore()
    await service.cleanUp()
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })

  describe('go with the account', () => {
    test.each([
      [
        'the learner',
        async ({ email, id }: TestAccount) => {
          const { AccountService } = await import('@/features/account/service')
          expect(await new AccountService(async () => payload).deleteOwnAccount({ email, id }, PASSWORD)).toEqual({ kind: 'deleted' })
        },
      ],
      ['an admin', async ({ id }: TestAccount) => void (await payload.delete({ collection: 'users', id, overrideAccess: true }))],
    ])('when %s deletes it: rows and files', async (by, deleteAccount) => {
      const leaving = await createAccount(payload, `Leaving by ${by}`)
      await send(leaving)
      await send(leaving, 'introduction')
      const kept = await send(anna)

      await deleteAccount(leaving)

      expect((await rows()).map(({ id }) => id)).toEqual([kept.id])
      expect(await files()).toEqual((await rows()).map(({ file }) => file))
    })

    test('and one sent meanwhile leaves nothing behind', async () => {
      const gone = await createAccount(payload, 'Gone Already')
      await payload.delete({ collection: 'users', id: gone.id, overrideAccess: true })
      await expect(send(gone)).rejects.toThrow()
      expect(await files()).toEqual([])
    })
  })

  test('are in the account download with their sound, and without those of others', async () => {
    const { id } = await send(anna)
    await send(ben)
    const { AccountService } = await import('@/features/account/service')
    let text = ''
    for await (const part of new AccountService(async () => payload).ownData({ accountStatus: 'active', id: anna.id, role: 'learner' })) text += part

    expect(JSON.parse(text).voiceSamples).toEqual([
      {
        agreedAt: now.toISOString(),
        bytes: 1652,
        createdAt: expect.any(String),
        deletedAt: null,
        id,
        seconds: 61,
        sentAt: now.toISOString(),
        sound: `data:audio/webm;base64,${tone('webm').toString('base64')}`,
        step: 'read-aloud',
        type: 'audio/webm',
        updatedAt: expect.any(String),
      },
    ])
  })

  test('can be read over the API by their learner and admins only, and written by nobody', async () => {
    const api = restApi(payload)
    const [own, other, editor, admin] = [
      await api.account('own learner', 'learner'),
      await api.account('other learner', 'learner'),
      await api.account('an editor', 'editor'),
      await api.account('an admin', 'admin'),
    ]
    const { id } = await send({ email: own.email, id: Number(own.id) })
    const read = async (as: typeof own | null) => (await api.call('GET', 'voice-samples', as)).body as { docs?: { id: number }[] }

    expect((await read(own)).docs).toMatchObject([{ id }])
    expect((await read(own)).docs?.[0]).not.toHaveProperty('file')
    expect((await read(admin)).docs).toMatchObject([{ file: expect.any(String), id }])
    for (const as of [other, editor]) expect((await read(as)).docs).toEqual([])
    expect((await read(null)).docs).toBeUndefined()
    for (const as of [null, own, admin]) expect((await api.call('DELETE', `voice-samples/${id}`, as)).status).toBe(403)
    expect(await files()).toHaveLength(1)
    // It loads every route of the API.
  }, 30_000)

  test('are never served by the route for images, however their folder is written', async () => {
    const { REST_GET } = await import('@payloadcms/next/routes')
    const config = (await import('../../../payload.config')).default
    await send(anna)
    const [file] = await files()
    for (const name of [file, `voice-samples/${file}`, `./voice-samples/${file}`, `voice-samples//${file}`, `x/../voice-samples/${file}`]) {
      const address = `http://localhost/api/media/file/${encodeURIComponent(name)}`
      const answer = await REST_GET(config)(new Request(address), { params: Promise.resolve({ slug: ['media', 'file', name] }) })
      expect(answer.status, name).toBeGreaterThanOrEqual(400)
      expect(answer.headers.get('content-type') ?? '', name).not.toMatch(/audio|video/)
    }
  })
})
