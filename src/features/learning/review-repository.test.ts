import { describe, expect, test, vi } from 'vitest'

import { PayloadCardFacts, PayloadReviewCards } from './review-repository'
import type { SchedulerState } from './scheduler'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }

const before: SchedulerState = {
  difficulty: 0,
  due: new Date('2026-12-01T09:00:00.000Z'),
  elapsedDays: 0,
  lapses: 0,
  lastReview: null,
  learningStep: 0,
  reps: 0,
  scheduledDays: 0,
  stability: 0,
  state: 'new',
}
const after: SchedulerState = {
  ...before,
  difficulty: 2.1,
  due: new Date('2026-12-01T09:10:00.000Z'),
  lastReview: new Date('2026-12-01T09:00:00.000Z'),
  learningStep: 1,
  reps: 1,
  stability: 2.3,
  state: 'learning',
}

const storedCard = {
  cardType: 'meaning',
  createdAt: '2026-12-01T08:00:00.000Z',
  difficulty: 0,
  due: '2026-12-01T09:00:00.000Z',
  elapsedDays: 0,
  id: 3,
  lapses: 0,
  lastReview: null,
  learningStep: 0,
  reps: 0,
  scheduledDays: 0,
  stability: 0,
  state: 'new',
  word: 40,
}

function payloadWith(overrides: Record<string, unknown> = {}) {
  const payload = {
    create: vi.fn(async () => ({ id: 1 })),
    db: {
      beginTransaction: vi.fn(async () => 'tx-1'),
      commitTransaction: vi.fn(async () => undefined),
      drizzle: { execute: vi.fn<(query: unknown) => Promise<{ rowCount: number; rows: unknown[] }>>(async () => ({ rowCount: 2, rows: [] })) },
      rollbackTransaction: vi.fn(async () => undefined),
    },
    find: vi.fn(async () => ({ docs: [] })),
    update: vi.fn(async () => ({ docs: [{ id: 3 }], errors: [] })),
    ...overrides,
  }
  return { client: async () => payload as never, payload }
}

/** The SQL a drizzle `sql` template holds, as text. */
const queryText = (query: unknown) => JSON.stringify(query).replace(/\\"/g, '"')

const answer = {
  after,
  before,
  cardId: 3,
  rating: 'good' as const,
  reviewedAt: new Date('2026-12-01T09:00:00.000Z'),
  wordId: 40,
}

describe('PayloadReviewCards', () => {
  test("reads each word's review state in one query: introduced with its first card, at its lowest stability", async () => {
    const { client, payload } = payloadWith()
    payload.db.drizzle.execute.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ introduced_at: '2026-12-01T08:00:00.000Z', stability: '2.5', word_id: 40 }],
    } as never)

    const states = await new PayloadReviewCards(learner, client).findByLearner(7)

    expect(states).toEqual([{ introducedAt: new Date('2026-12-01T08:00:00.000Z'), stabilityDays: 2.5, wordId: 40 }])
    const query = queryText(payload.db.drizzle.execute.mock.calls[0]?.[0])
    expect(query).toMatch(/min\("created_at"\)/)
    expect(query).toMatch(/min\("stability"\)/)
    expect(query).toMatch(/GROUP BY "word_id"/)
  })

  test("reads the learner's due cards under their own access, by due time", async () => {
    const { client, payload } = payloadWith({ find: vi.fn(async () => ({ docs: [storedCard] })) })
    const now = new Date('2026-12-01T10:00:00.000Z')

    const cards = await new PayloadReviewCards(learner, client).findDue(7, now)

    expect(cards).toEqual([
      {
        cardType: 'meaning',
        createdAt: new Date('2026-12-01T08:00:00.000Z'),
        id: 3,
        scheduling: before,
        wordId: 40,
      },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'review-cards',
        overrideAccess: false,
        pagination: false,
        sort: ['due', 'id'],
        user: learner,
        where: { and: [{ learner: { equals: 7 } }, { due: { less_than_equal: now.toISOString() } }] },
      }),
    )
  })

  test('makes many cards in one statement, skipping those the learner has', async () => {
    const { client, payload } = payloadWith()

    const made = await new PayloadReviewCards(learner, client).addMany(7, [
      { cardType: 'meaning', createdAt: before.due, scheduling: before, wordId: 40 },
      { cardType: 'gender-and-plural', createdAt: before.due, scheduling: before, wordId: 40 },
    ])

    expect(made).toBe(2)
    expect(payload.db.drizzle.execute).toHaveBeenCalledTimes(1)
    expect(queryText(payload.db.drizzle.execute.mock.calls[0]?.[0])).toMatch(
      /ON CONFLICT \("learner_id", "word_id", "card_type"\) WHERE "card_type" IN \('meaning', 'gender-and-plural', 'principal-parts'\) DO NOTHING/,
    )
  })

  test("writes the log entry and the card's new state in one transaction, as the learner", async () => {
    const { client, payload } = payloadWith()

    expect(await new PayloadReviewCards(learner, client).recordAnswer(7, answer)).toBe('recorded')

    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'review-logs',
        data: expect.objectContaining({
          after: expect.objectContaining({ reps: 1, stability: 2.3, state: 'learning' }),
          before: expect.objectContaining({ reps: 0, state: 'new' }),
          card: 3,
          rating: 'good',
          reviewNumber: 1,
          reviewedAt: '2026-12-01T09:00:00.000Z',
        }),
        overrideAccess: false,
        req: expect.objectContaining({ transactionID: 'tx-1' }),
      }),
    )
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'review-cards',
        data: expect.objectContaining({ due: '2026-12-01T09:10:00.000Z', reps: 1, stability: 2.3 }),
        overrideAccess: false,
        req: expect.objectContaining({ transactionID: 'tx-1' }),
        where: { and: [{ id: { equals: 3 } }, { reps: { equals: 0 } }, { word: { equals: 40 } }] },
      }),
    )
    expect(payload.db.commitTransaction).toHaveBeenCalledWith('tx-1')
    expect(payload.db.rollbackTransaction).not.toHaveBeenCalled()
  })

  test('rolls back when the review was already logged (a double submit), and says so', async () => {
    const { client, payload } = payloadWith({
      create: vi.fn(async () => {
        throw new Error('The following field is invalid: reviewNumber')
      }),
      find: vi.fn(async () => ({ docs: [{ id: 9 }] })),
    })

    expect(await new PayloadReviewCards(learner, client).recordAnswer(7, answer)).toBe('already-recorded')

    expect(payload.db.rollbackTransaction).toHaveBeenCalledWith('tx-1')
    expect(payload.db.commitTransaction).not.toHaveBeenCalled()
    expect(payload.update).not.toHaveBeenCalled()
  })

  test('rolls back when the card has moved on since, and says so', async () => {
    const { client, payload } = payloadWith({ update: vi.fn(async () => ({ docs: [], errors: [] })) })

    expect(await new PayloadReviewCards(learner, client).recordAnswer(7, answer)).toBe('already-recorded')

    expect(payload.db.rollbackTransaction).toHaveBeenCalledWith('tx-1')
    expect(payload.db.commitTransaction).not.toHaveBeenCalled()
  })

  test('rolls back the log entry too when the card moved to another word since it was shown (#41)', async () => {
    // A move committed between the engine's check and this transaction: the
    // card is on the successor now, so the update guarded by the shown word
    // matches nothing, and the log entry made before it is rolled back.
    const { client, payload } = payloadWith({ update: vi.fn(async () => ({ docs: [], errors: [] })) })

    expect(await new PayloadReviewCards(learner, client).recordAnswer(7, answer)).toBe('already-recorded')

    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ and: expect.arrayContaining([{ word: { equals: 40 } }]) }) }),
    )
    expect(payload.db.rollbackTransaction).toHaveBeenCalledWith('tx-1')
    expect(payload.db.commitTransaction).not.toHaveBeenCalled()
  })

  test("fails the answer, rolled back, when the card's update fails (Payload reports it in errors, not by throwing)", async () => {
    const { client, payload } = payloadWith({
      update: vi.fn(async () => ({
        docs: [],
        errors: [{ id: 3, isPublic: false, message: 'canceling statement due to statement timeout' }],
      })),
    })

    await expect(new PayloadReviewCards(learner, client).recordAnswer(7, answer)).rejects.toThrow(
      'canceling statement due to statement timeout',
    )
    expect(payload.db.rollbackTransaction).toHaveBeenCalledWith('tx-1')
    expect(payload.db.commitTransaction).not.toHaveBeenCalled()
  })

  test('rolls back and passes on any other failure', async () => {
    const { client, payload } = payloadWith({
      create: vi.fn(async () => {
        throw new Error('connection lost')
      }),
    })

    await expect(new PayloadReviewCards(learner, client).recordAnswer(7, answer)).rejects.toThrow('connection lost')
    expect(payload.db.rollbackTransaction).toHaveBeenCalledWith('tx-1')
  })

  test("reads the card types the learner has for some words, under their own access (#41)", async () => {
    const { client, payload } = payloadWith({
      find: vi.fn(async () => ({ docs: [{ cardType: 'meaning', id: 3, word: 40 }, { cardType: 'principal-parts', id: 4, word: { id: 40 } }] })),
    })
    const cards = new PayloadReviewCards(learner, client)

    expect(await cards.findCardTypes(7, [40, 41])).toEqual([
      { cardType: 'meaning', wordId: 40 },
      { cardType: 'principal-parts', wordId: 40 },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'review-cards',
        overrideAccess: false,
        pagination: false,
        user: learner,
        where: { and: [{ learner: { equals: 7 } }, { word: { in: [40, 41] } }] },
      }),
    )
    expect(await cards.findCardTypes(7, [])).toEqual([])
    expect(payload.find).toHaveBeenCalledTimes(1)
    await expect(cards.findCardTypes(99, [40])).rejects.toThrow(/another learner/)
  })

  test("never reads or writes another learner's cards", async () => {
    const { client, payload } = payloadWith()
    const cards = new PayloadReviewCards(learner, client)

    await expect(cards.findByLearner(99)).rejects.toThrow(/another learner/)
    await expect(cards.findDue(99, new Date())).rejects.toThrow(/another learner/)
    await expect(cards.findCard(99, 3)).rejects.toThrow(/another learner/)
    await expect(cards.addMany(99, [])).rejects.toThrow(/another learner/)
    await expect(cards.recordAnswer(99, answer)).rejects.toThrow(/another learner/)
    expect(payload.db.drizzle.execute).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
  })
})

describe('PayloadCardFacts', () => {
  test('reads what decides the card types of published words', async () => {
    const find = vi.fn(async () => ({
      docs: [
        {
          gender: 'der',
          id: 40,
          noun: { pluralOnly: null, singularOnly: false },
          pluralForm: 'Männer',
          wordType: 'noun',
        },
        {
          id: 41,
          verb: { irregular: true, partizip2: 'gegangen', praeteritum: 'ging', verbType: 'strong' },
          wordType: 'verb',
        },
      ],
    }))

    const facts = await new PayloadCardFacts(find as never).findCardFacts([40, 41])

    expect(facts).toEqual([
      {
        gender: 'der',
        irregular: false,
        partizip2: null,
        plural: 'Männer',
        pluralOnly: false,
        praeteritum: null,
        singularOnly: false,
        verbType: null,
        wordId: 40,
        wordType: 'noun',
      },
      {
        gender: null,
        irregular: true,
        partizip2: 'gegangen',
        plural: null,
        pluralOnly: false,
        praeteritum: 'ging',
        singularOnly: false,
        verbType: 'strong',
        wordId: 41,
        wordType: 'verb',
      },
    ])
    expect(find).toHaveBeenCalledWith(
      'words',
      expect.objectContaining({ pagination: false, where: { id: { in: [40, 41] } } }),
    )
  })
})
