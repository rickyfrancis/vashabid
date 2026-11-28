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
  test('reads every active, published word with a rank and a batch, in rank order', async () => {
    const find = vi.fn(async () => ({
      docs: [
        { batch: 1, id: 1, meanings: [{ usageLabels: ['vulgar'] }], rank: 1, usageLabels: [] },
        { batch: null, id: 2, rank: null },
      ],
    }))

    const words = await new PayloadContentIndex(find as never).findWords()

    expect(words).toEqual([
      { batch: 1, id: 1, meanings: [{ usageLabels: ['vulgar'] }], rank: 1, usageLabels: [] },
    ])
    expect(find).toHaveBeenCalledWith(
      'words',
      expect.objectContaining({ depth: 0, pagination: false, sort: 'rank' }),
    )
  })
})
