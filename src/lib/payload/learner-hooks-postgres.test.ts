// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/**
 * Learners' own memory hooks (#86) through the REST routes the app serves,
 * on a real Postgres. Runs where a database server is configured (CI has
 * one; locally `.env.local`); the database is its own and dropped after.
 */
const url = process.env.DATABASE_URL

type Role = 'admin' | 'editor' | 'other learner' | 'owner' | 'visitor'

describe.skipIf(!url)("learners' memory hooks over REST (real Postgres)", () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  const accounts = {} as Record<Exclude<Role, 'visitor'>, ApiAccount>
  const as = (role: Role) => (role === 'visitor' ? null : accounts[role])
  let words = 0

  /** A published word, in the vocabulary of the given accounts. */
  async function wordOf(...learners: ApiAccount[]): Promise<number> {
    words += 1
    const { id } = await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: 'beach' }] },
        headword: `Strand ${words}`,
        lemma: `Strand ${words}`,
        slug: `strand-${words}`,
        wordType: 'noun',
      } as never,
      overrideAccess: true,
    })
    for (const { id: learner } of learners) {
      await payload.create({
        collection: 'vocabulary',
        data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'added-from-page', learner, word: id } as never,
        overrideAccess: true,
      })
    }
    return Number(id)
  }

  /** The owner's stored hook on a word of its own. */
  async function storedHook(): Promise<number> {
    const { id } = await payload.create({
      collection: 'learner-hooks',
      data: { keyword: 'strand', learner: accounts.owner.id, word: await wordOf(accounts.owner) } as never,
      overrideAccess: true,
    })
    return Number(id)
  }

  const read = (id: number) =>
    payload.findByID({ collection: 'learner-hooks', depth: 0, disableErrors: true, id, overrideAccess: true })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('hooks86l'))
    api = restApi(payload)
    accounts.owner = await api.account('owner', 'learner')
    accounts['other learner'] = await api.account('other learner', 'learner')
    accounts.editor = await api.account('editor', 'editor')
    accounts.admin = await api.account('admin', 'admin')
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test.each([
    ['visitor', 403],
    ['owner', 200],
    ['other learner', 404],
    ['editor', 404],
    ['admin', 200],
  ] as const)("read: %s gets %i for the owner's hook", async (role, status) => {
    const id = await storedHook()

    expect((await api.call('GET', `learner-hooks/${id}`, as(role))).status).toBe(status)
    const list = await api.call('GET', 'learner-hooks?limit=200&depth=0', as(role))
    const listed = (list.body.docs ?? []).some((doc: { id: number }) => doc.id === id)
    expect(listed).toBe(status === 200)
    const count = await api.call('GET', `learner-hooks/count?where[id][equals]=${id}`, as(role))
    expect(count.body.totalDocs ?? 0).toBe(status === 200 ? 1 : 0)
  })

  test.each([
    ['visitor', 403],
    ['owner', 201],
    ['other learner', 201],
    ['editor', 201],
  ] as const)('create: %s gets %i, and the hook is theirs whatever the request says', async (role, status) => {
    const word = await wordOf(...Object.values(accounts))
    const response = await api.call('POST', 'learner-hooks?depth=0', as(role), {
      keyword: 'strand',
      learner: accounts.admin.id,
      word,
    })

    expect(response.status).toBe(status)
    const { docs } = await payload.find({
      collection: 'learner-hooks',
      depth: 0,
      overrideAccess: true,
      where: { word: { equals: word } },
    })
    expect(docs.map((doc) => doc.learner)).toEqual(status === 201 ? [as(role)!.id] : [])
  })

  test("create: an admin can file one for a learner, on a word of that learner's vocabulary", async () => {
    const word = await wordOf(accounts.owner)
    const data = { keyword: 'strand', word }

    expect((await api.call('POST', 'learner-hooks', accounts.admin, { ...data, learner: accounts.owner.id })).status).toBe(201)
    expect(
      (await api.call('POST', 'learner-hooks', accounts.admin, { ...data, learner: accounts['other learner'].id })).status,
    ).toBe(400)
  })

  test.each([
    ['visitor', 403],
    ['owner', 200],
    ['other learner', 403],
    ['editor', 403],
    ['admin', 200],
  ] as const)("update: %s gets %i for the owner's hook", async (role, status) => {
    const id = await storedHook()

    expect((await api.call('PATCH', `learner-hooks/${id}`, as(role), { keyword: 'changed' })).status).toBe(status)
    await api.call('PATCH', `learner-hooks?where[id][equals]=${id}`, as(role), { scene: 'in bulk' })
    expect(await read(id)).toMatchObject(
      status === 200 ? { keyword: 'changed', scene: 'in bulk' } : { keyword: 'strand', scene: null },
    )
  })

  test.each([
    ['visitor', 403],
    ['owner', 200],
    ['other learner', 403],
    ['editor', 403],
    ['admin', 200],
  ] as const)("delete: %s gets %i for the owner's hook", async (role, status) => {
    const id = await storedHook()

    if (status !== 200) await api.call('DELETE', `learner-hooks?where[id][equals]=${id}`, as(role))
    expect((await api.call('DELETE', `learner-hooks/${id}`, as(role))).status).toBe(status)
    expect(await read(id)).toEqual(status === 200 ? null : expect.objectContaining({ id }))
  })

  test('a learner cannot hand a hook to another learner or word', async () => {
    const id = await storedHook()
    const before = (await read(id))!
    const word = await wordOf(accounts.owner)

    await api.call('PATCH', `learner-hooks/${id}`, accounts.owner, { learner: accounts['other learner'].id, word })

    expect(await read(id)).toMatchObject({ learner: before.learner, word: before.word })
  })

  test('a hook needs the word in the vocabulary; a retired word counts', async () => {
    const elsewhere = await wordOf(accounts['other learner'])
    const refused = await api.call('POST', 'learner-hooks', accounts.owner, { keyword: 'strand', word: elsewhere })
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain('not in the vocabulary')

    const retired = await wordOf(accounts.owner)
    await payload.update({
      collection: 'vocabulary',
      data: { retired: true },
      overrideAccess: true,
      where: { word: { equals: retired } },
    })
    expect((await api.call('POST', 'learner-hooks', accounts.owner, { keyword: 'strand', word: retired })).status).toBe(201)
  })

  test('one hook per learner and word; two learners each have their own', async () => {
    const word = await wordOf(accounts.owner, accounts['other learner'])
    const data = { keyword: 'strand', word }

    expect((await api.call('POST', 'learner-hooks', accounts.owner, data)).status).toBe(201)
    expect((await api.call('POST', 'learner-hooks', accounts.owner, data)).status).toBe(400)
    expect((await api.call('POST', 'learner-hooks', accounts['other learner'], data)).status).toBe(201)
  })

  describe('keyword and scene', () => {
    const add = async (data: Record<string, unknown>) =>
      api.call('POST', 'learner-hooks?depth=0', accounts.owner, { word: await wordOf(accounts.owner), ...data })

    test('are stored trimmed, as plain text', async () => {
      const { body } = await add({ keyword: '  <b>strand</b> ', scene: '\n a strand of seaweed \n' })

      expect(body.doc).toMatchObject({ keyword: '<b>strand</b>', keepEditorsImage: false, scene: 'a strand of seaweed' })
    })

    test.each([
      ['80 characters', 'k'.repeat(80), 201],
      ['81 characters', 'k'.repeat(81), 400],
      ['only spaces', '   ', 400],
      ['nothing', undefined, 400],
    ])('a keyword of %s', async (_, keyword, status) => {
      expect((await add({ keyword })).status).toBe(status)
    })

    test.each([
      ['500 characters', 's'.repeat(500), 201],
      ['500 characters with line breaks as a browser form sends them', `${'s'.repeat(249)}\r\n${'s'.repeat(250)}`, 201],
      ['501 characters', 's'.repeat(501), 400],
    ])('a scene of %s', async (_, scene, status) => {
      expect((await add({ keyword: 'strand', scene })).status).toBe(status)
    })
  })

  test("deleting a learner deletes their hooks and nobody else's", async () => {
    const leaving = await api.account('leaving', 'learner')
    const word = await wordOf(leaving, accounts.owner)
    for (const account of [leaving, accounts.owner]) {
      expect((await api.call('POST', 'learner-hooks', account, { keyword: 'strand', word })).status).toBe(201)
    }

    expect((await api.call('DELETE', `users/${leaving.id}`, accounts.admin)).status).toBe(200)

    const { docs } = await payload.find({
      collection: 'learner-hooks',
      depth: 0,
      overrideAccess: true,
      where: { word: { equals: word } },
    })
    expect(docs.map((doc) => doc.learner)).toEqual([accounts.owner.id])
  })
})
