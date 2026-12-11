import { describe, expect, test, vi } from 'vitest'

import { PayloadContentIndex, PayloadVocabularyRepository } from './repository'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }

function payloadWith(overrides: Record<string, unknown> = {}) {
  const payload = {
    create: vi.fn(async () => ({})),
    db: { drizzle: { execute: vi.fn(async () => ({ rowCount: 3 })) } },
    find: vi.fn(async () => ({ docs: [] })),
    update: vi.fn(async () => ({})),
    ...overrides,
  }
  return { client: async () => payload as never, payload }
}

describe('PayloadVocabularyRepository', () => {
  test("reads the learner's own entries under their access", async () => {
    const { client, payload } = payloadWith({
      find: vi.fn(async () => ({
        docs: [
          {
            addedAt: '2026-11-28T10:00:00.000Z',
            addedHow: 'added-from-page',
            id: 1,
            known: null,
            retired: null,
            word: 4,
          },
        ],
      })),
    })

    const entries = await new PayloadVocabularyRepository(learner, client).findByLearner(7)

    expect(entries).toEqual([
      {
        addedAt: new Date('2026-11-28T10:00:00.000Z'),
        addedHow: 'added-from-page',
        known: false,
        retired: false,
        wordId: 4,
      },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'vocabulary',
        overrideAccess: false,
        pagination: false,
        user: learner,
        where: { learner: { equals: 7 } },
      }),
    )
  })

  test('adds one entry as the learner, who the collection stamps as its owner', async () => {
    const { client, payload } = payloadWith()
    const addedAt = new Date('2026-11-28T10:00:00.000Z')

    await new PayloadVocabularyRepository(learner, client).add(7, {
      addedAt,
      addedHow: 'added-from-page',
      known: true,
      retired: false,
      wordId: 4,
    })

    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'vocabulary',
        data: { addedAt: addedAt.toISOString(), addedHow: 'added-from-page', known: true, word: 4 },
        overrideAccess: false,
        user: learner,
      }),
    )
  })

  test('adds many entries in one statement and reports how many were new', async () => {
    const { client, payload } = payloadWith()

    const added = await new PayloadVocabularyRepository(learner, client).addMany(7, [
      { addedAt: new Date(), addedHow: 'starting-batch', known: true, retired: false, wordId: 1 },
      { addedAt: new Date(), addedHow: 'starting-batch', known: true, retired: false, wordId: 2 },
    ])

    expect(added).toBe(3)
    expect(payload.db.drizzle.execute).toHaveBeenCalledTimes(1)
  })

  test("never writes into another learner's vocabulary", async () => {
    const { client, payload } = payloadWith()
    const repository = new PayloadVocabularyRepository(learner, client)
    const entry = {
      addedAt: new Date(),
      addedHow: 'starting-batch' as const,
      known: true,
      retired: false,
      wordId: 1,
    }

    await expect(repository.addMany(99, [entry])).rejects.toThrow(/another learner/)
    await expect(repository.add(99, entry)).rejects.toThrow(/another learner/)
    await expect(repository.findByLearner(99)).rejects.toThrow(/another learner/)
    expect(payload.db.drizzle.execute).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
  })
})

describe('PayloadContentIndex', () => {
  test('reads every active, published word in rank order, with the labels the hide rule reads', async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { batch: 1, id: 1, rank: 1 },
        { batch: 1, id: 2, rank: 2 },
      ],
    }))
    const find = vi.fn(async () => ({
      docs: [{ id: 2, meanings: [{ usageLabels: ['vulgar'] }], usageLabels: ['colloquial'] }],
    }))

    const words = await new PayloadContentIndex(
      async () => ({ db: { drizzle: { execute } } }) as never,
      find as never,
    ).findWords()

    expect(words).toEqual([
      { batch: 1, cefrLevel: null, coverageShareSpoken: null, coverageShareWritten: null, id: 1, meanings: [], rank: 1, usageLabels: [] },
      {
        batch: 1,
        cefrLevel: null,
        coverageShareSpoken: null,
        coverageShareWritten: null,
        id: 2,
        meanings: [{ usageLabels: ['vulgar'] }],
        rank: 2,
        usageLabels: ['colloquial'],
      },
    ])
    expect(execute).toHaveBeenCalledTimes(1)
    // Only the words carrying a label the hide rule hides, through Payload (access applies).
    expect(find).toHaveBeenCalledWith(
      'words',
      expect.objectContaining({
        pagination: false,
        where: {
          and: [
            { lifecycleStatus: { equals: 'active' } },
            {
              or: [
                { usageLabels: { in: ['vulgar', 'offensive'] } },
                { 'meanings.usageLabels': { in: ['vulgar', 'offensive'] } },
              ],
            },
          ],
        },
      }),
    )
  })

  test('includes published words without a rank or batch (made by hand), after the ranked ones and outside every batch', async () => {
    type Rows = { rows: { batch: number | null; id: number; rank: number | null }[] }
    const execute = vi.fn<(query: unknown) => Promise<Rows>>(async () => ({
      rows: [
        { batch: 1, id: 1, rank: 1 },
        { batch: null, id: 9, rank: null },
      ],
    }))
    const find = vi.fn(async () => ({ docs: [] }))

    const words = await new PayloadContentIndex(
      async () => ({ db: { drizzle: { execute } } }) as never,
      find as never,
    ).findWords()

    expect(words).toEqual([
      { batch: 1, cefrLevel: null, coverageShareSpoken: null, coverageShareWritten: null, id: 1, meanings: [], rank: 1, usageLabels: [] },
      { batch: null, cefrLevel: null, coverageShareSpoken: null, coverageShareWritten: null, id: 9, meanings: [], rank: null, usageLabels: [] },
    ])
    const query = JSON.stringify(execute.mock.calls[0]?.[0])
    expect(query).not.toMatch(/IS NOT NULL/)
    expect(query).toMatch(/NULLS LAST/)
  })

  test("reads each word's coverage shares (Postgres numerics come back as text); a word not measured has none", async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { batch: 1, coverage_share_spoken: '3.25', coverage_share_written: '1.5', id: 1, rank: 1 },
        { batch: 1, coverage_share_spoken: null, coverage_share_written: null, id: 2, rank: 2 },
      ],
    }))

    const words = await new PayloadContentIndex(
      async () => ({ db: { drizzle: { execute } } }) as never,
      vi.fn(async () => ({ docs: [] })) as never,
    ).findWords()

    expect(words.map(({ coverageShareSpoken, coverageShareWritten, id }) => ({ coverageShareSpoken, coverageShareWritten, id }))).toEqual([
      { coverageShareSpoken: 3.25, coverageShareWritten: 1.5, id: 1 },
      { coverageShareSpoken: null, coverageShareWritten: null, id: 2 },
    ])
    expect(JSON.stringify(execute.mock.calls[0])).toMatch(/measures_coverage_share_spoken/)
  })

  test("reads each word's CEFR level (the progress view, #40); a word without one has none", async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { batch: 1, cefr_level: 'A1', id: 1, rank: 1 },
        { batch: 1, cefr_level: null, id: 2, rank: 2 },
      ],
    }))

    const words = await new PayloadContentIndex(
      async () => ({ db: { drizzle: { execute } } }) as never,
      vi.fn(async () => ({ docs: [] })) as never,
    ).findWords()

    expect(words.map(({ cefrLevel, id }) => ({ cefrLevel, id }))).toEqual([
      { cefrLevel: 'A1', id: 1 },
      { cefrLevel: null, id: 2 },
    ])
    expect(JSON.stringify(execute.mock.calls[0])).toMatch(/cefr_level/)
  })

  test('reads one active, published word with its labels, or null (an answer, #41)', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ batch: 1, coverage_share_spoken: '2', coverage_share_written: null, id: 4, rank: 4 }],
      })
      .mockResolvedValueOnce({ rows: [] })
    const find = vi.fn(async () => ({ docs: [{ id: 4, meanings: [{ usageLabels: ['vulgar'] }], usageLabels: [] }] }))
    const index = new PayloadContentIndex(async () => ({ db: { drizzle: { execute } } }) as never, find as never)

    expect(await index.findWord(4)).toEqual({
      batch: 1,
      cefrLevel: null,
      coverageShareSpoken: 2,
      coverageShareWritten: null,
      id: 4,
      meanings: [{ usageLabels: ['vulgar'] }],
      rank: 4,
      usageLabels: [],
    })
    const query = JSON.stringify(execute.mock.calls[0]?.[0])
    expect(query).toMatch(/_status/)
    expect(query).toMatch(/lifecycle_status/)
    expect(find).toHaveBeenCalledWith('words', expect.objectContaining({ where: { id: { equals: 4 } } }))

    expect(await index.findWord(5)).toBeNull()
    expect(find).toHaveBeenCalledTimes(1)
  })
})
