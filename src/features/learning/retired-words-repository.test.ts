import { describe, expect, test, vi } from 'vitest'

import { PayloadRetiredWords, PayloadWordLookup } from './retired-words-repository'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }

function payloadWith(overrides: Record<string, unknown> = {}) {
  const payload = {
    db: {
      drizzle: {
        execute: vi.fn<(query: unknown) => Promise<{ rows: unknown[] }>>(async () => ({ rows: [{ removed: 1 }] })),
      },
    },
    delete: vi.fn(async () => ({ docs: [{ id: 5 }], errors: [] })),
    find: vi.fn(async () => ({ docs: [] })),
    ...overrides,
  }
  return { client: async () => payload as never, payload }
}

/** The SQL text and parameters of a drizzle `sql` query, for matching. */
function sqlOf(query: unknown): string {
  return JSON.stringify(query)
}

describe('PayloadRetiredWords', () => {
  test("reads the learner's retired entries under their access", async () => {
    const { client, payload } = payloadWith({
      find: vi.fn(async () => ({
        docs: [{ addedAt: '2026-11-28T10:00:00.000Z', addedHow: 'batch-path', id: 5, known: false, retired: true, word: 40 }],
      })),
    })

    const entries = await new PayloadRetiredWords(learner, client).findRetired(7)

    expect(entries).toEqual([
      { addedAt: new Date('2026-11-28T10:00:00.000Z'), addedHow: 'batch-path', known: false, retired: true, wordId: 40 },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'vocabulary',
        overrideAccess: false,
        user: learner,
        where: { and: [{ learner: { equals: 7 } }, { retired: { equals: true } }] },
      }),
    )
  })

  test('removes only a retired entry of the learner, under their access', async () => {
    const { client, payload } = payloadWith()

    expect(await new PayloadRetiredWords(learner, client).removeRetired(7, 40)).toBe(true)

    expect(payload.delete).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'vocabulary',
        overrideAccess: false,
        user: learner,
        where: { and: [{ learner: { equals: 7 } }, { word: { equals: 40 } }, { retired: { equals: true } }] },
      }),
    )
  })

  test('reports nothing removed when the entry is gone (a double submit)', async () => {
    const { client } = payloadWith({ delete: vi.fn(async () => ({ docs: [], errors: [] })) })

    expect(await new PayloadRetiredWords(learner, client).removeRetired(7, 40)).toBe(false)
  })

  test('moves in one statement: the retired entry out, the successor in as it was, the cards over', async () => {
    const { client, payload } = payloadWith()

    expect(
      await new PayloadRetiredWords(learner, client).moveToSuccessor(7, {
        cardTypes: ['meaning', 'principal-parts'],
        from: 40,
        to: 41,
      }),
    ).toBe(true)

    expect(payload.db.drizzle.execute).toHaveBeenCalledTimes(1)
    const query = sqlOf(payload.db.drizzle.execute.mock.calls[0]?.[0])
    expect(query).toMatch(/DELETE FROM \\"vocabulary\\"/)
    expect(query).toMatch(/\\"retired\\" = true/)
    expect(query).toMatch(/ON CONFLICT \(\\"learner_id\\", \\"word_id\\"\) DO NOTHING/)
    expect(query).toMatch(/UPDATE \\"review_cards\\"/)
    expect(query).toMatch(/NOT EXISTS/)
    expect(query).toContain('[\\"meaning\\",\\"principal-parts\\"]')
  })

  test('reports nothing moved when the entry is no longer retired', async () => {
    const execute = vi.fn(async () => ({ rows: [{ removed: '0' }] }))
    const { client } = payloadWith({ db: { drizzle: { execute } } })

    expect(
      await new PayloadRetiredWords(learner, client).moveToSuccessor(7, { cardTypes: ['meaning'], from: 40, to: 41 }),
    ).toBe(false)
  })

  test("refuses to touch another learner's vocabulary", async () => {
    const { client, payload } = payloadWith()
    const repository = new PayloadRetiredWords(learner, client)

    await expect(repository.findRetired(8)).rejects.toThrow(/another learner/)
    await expect(repository.removeRetired(8, 40)).rejects.toThrow(/another learner/)
    await expect(repository.moveToSuccessor(8, { cardTypes: ['meaning'], from: 40, to: 41 })).rejects.toThrow(
      /another learner/,
    )
    expect(payload.delete).not.toHaveBeenCalled()
    expect(payload.db.drizzle.execute).not.toHaveBeenCalled()
  })
})

describe('PayloadWordLookup', () => {
  test('reads retired words by id whatever their lifecycle status, and active published words by lemma', async () => {
    const word = { headword: 'erfahren', id: 40, lemma: 'erfahren', slug: 'erfahren-adjektiv', wordType: 'adjective' }
    const { client, payload } = payloadWith({ find: vi.fn(async () => ({ docs: [word] })) })
    const findPublished = vi.fn(async () => ({ docs: [{ ...word, id: 41, slug: 'erfahren', wordType: 'verb' }] }))
    const lookup = new PayloadWordLookup(client, findPublished as never)

    expect(await lookup.findWords([40])).toEqual([word])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'words', overrideAccess: true, where: { id: { in: [40] } } }),
    )

    expect(await lookup.findActiveByLemma(['erfahren'])).toEqual([
      { headword: 'erfahren', id: 41, lemma: 'erfahren', slug: 'erfahren', wordType: 'verb' },
    ])
    expect(findPublished).toHaveBeenCalledWith(
      'words',
      expect.objectContaining({
        where: { and: [{ lemma: { in: ['erfahren'] } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    )
  })

  test('asks nothing for no ids or lemmas', async () => {
    const { client, payload } = payloadWith()
    const findPublished = vi.fn()
    const lookup = new PayloadWordLookup(client, findPublished as never)

    expect(await lookup.findWords([])).toEqual([])
    expect(await lookup.findActiveByLemma([])).toEqual([])
    expect(payload.find).not.toHaveBeenCalled()
    expect(findPublished).not.toHaveBeenCalled()
  })
})
