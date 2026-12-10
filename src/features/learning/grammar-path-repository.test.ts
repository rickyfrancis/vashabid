import { PgDialect } from '@payloadcms/db-postgres/drizzle/pg-core'
import { describe, expect, test, vi } from 'vitest'

import { CachedGrammarIndex, PayloadGrammarIndex, PayloadGrammarProgress } from './grammar-path-repository'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }

describe('PayloadGrammarIndex', () => {
  test('reads every published, active topic with its prerequisites, labelled sentences and exercises', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { first_batch: '2', id: 1, prerequisites: [2, 9] },
          { first_batch: null, id: 2, prerequisites: null },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          // A word example labelled with topics 1 and 2; a word linked twice counts once.
          { grammar_topic_id: null, id: 100, topic_ids: [1, 2], word_ids: [4, 5, 4] },
          // Topic 1's own grammar example, with no linked word.
          { grammar_topic_id: 1, id: 101, topic_ids: null, word_ids: null },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { grading: 'exact', id: 30, topic_id: 1 },
          { grading: 'model-answer', id: 31, topic_id: 1 },
        ],
      })

    const topics = await new PayloadGrammarIndex(async () => ({ db: { drizzle: { execute } } }) as never).findTopics()

    expect(topics).toEqual([
      {
        exercises: [
          { grading: 'exact', id: 30 },
          { grading: 'model-answer', id: 31 },
        ],
        firstBatch: 2,
        id: 1,
        prerequisites: [2, 9],
        sentences: [
          { id: 100, wordIds: [4, 5] },
          { id: 101, wordIds: [] },
        ],
      },
      { exercises: [], firstBatch: null, id: 2, prerequisites: [], sentences: [{ id: 100, wordIds: [4, 5] }] },
    ])
    expect(execute).toHaveBeenCalledTimes(3)
    const [topicQuery, sentenceQuery, exerciseQuery] = execute.mock.calls.map(([query]) => JSON.stringify(query))
    for (const query of [topicQuery, sentenceQuery, exerciseQuery]) {
      expect(query).toMatch(/'published'/)
      expect(query).toMatch(/'active'/)
    }
    // A topic's own grammar examples and the word examples labelled with it.
    expect(sentenceQuery).toMatch(/grammar_topic_id/)
    expect(sentenceQuery).toMatch(/grammarTopics/)
  })
})

describe('CachedGrammarIndex', () => {
  test('reads the index once for every request within its time to live, then again', async () => {
    let now = 0
    const topics = [{ exercises: [], firstBatch: 1, id: 1, prerequisites: [], sentences: [] }]
    const inner = { findTopics: vi.fn(async () => topics) }
    const index = new CachedGrammarIndex(inner, 60_000, () => now)

    await Promise.all([index.findTopics(), index.findTopics()])
    now = 59_999
    expect(await index.findTopics()).toEqual(topics)
    expect(inner.findTopics).toHaveBeenCalledTimes(1)

    now = 60_000
    await index.findTopics()
    expect(inner.findTopics).toHaveBeenCalledTimes(2)
  })

  test('does not keep a failed read', async () => {
    const inner = {
      findTopics: vi.fn().mockRejectedValueOnce(new Error('database down')).mockResolvedValueOnce([]),
    }
    const index = new CachedGrammarIndex(inner, 60_000, () => 0)

    await expect(index.findTopics()).rejects.toThrow('database down')
    expect(await index.findTopics()).toEqual([])
  })
})

function payloadWith(overrides: Record<string, unknown> = {}) {
  const payload = {
    create: vi.fn(async () => ({})),
    find: vi.fn(async () => ({ docs: [] })),
    findByID: vi.fn(async () => null),
    update: vi.fn(async () => ({})),
    ...overrides,
  }
  return { client: async () => payload as never, payload }
}

const FIRST = new Date('2026-12-10T10:00:00.000Z')
const SECOND = new Date('2026-12-10T10:05:00.000Z')
const A = '6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90'
const B = '0d9e8f7a-6b5c-4d3e-8f2a-1b0c9d8e7f60'

/**
 * A database whose transactions run one at a time, as two writes to the same
 * row do under its lock; each transaction's statements are kept as SQL text.
 */
function transactionalPayloadWith({ keptAttemptIds = [] as string[] } = {}) {
  const dialect = new PgDialect()
  const kept = new Set(keptAttemptIds)
  const transactions: { params: unknown[]; sql: string }[][] = []
  let queue: Promise<unknown> = Promise.resolve()
  const drizzle = {
    transaction: vi.fn(<T,>(work: (tx: unknown) => Promise<T>) => {
      const run = queue.then(async () => {
        const statements: { params: unknown[]; sql: string }[] = []
        transactions.push(statements)
        // Yield between statements, so a second transaction would interleave if it were not queued.
        const execute = async (query: never) => {
          await Promise.resolve()
          const statement = dialect.sqlToQuery(query)
          statements.push(statement)
          // The attempts' primary key is the attempt id: one already kept is not inserted again.
          if (statement.sql.includes('INSERT INTO "exercise_results_attempts"')) {
            const attemptId = statement.params.find((param) => typeof param === 'string' && param.includes('-')) as string
            if (kept.has(attemptId)) return { rows: [] }
            kept.add(attemptId)
            return { rows: [{ id: attemptId }] }
          }
          return { rows: [{ id: 5 }] }
        }
        return work({ execute })
      })
      queue = run.catch(() => {})
      return run
    }),
  }
  const { client, payload } = payloadWith({ db: { drizzle } })
  return { client, payload, transactions }
}

describe('PayloadGrammarProgress', () => {
  test("reads the learner's latest results under their access", async () => {
    const { client, payload } = payloadWith({
      find: vi.fn(async () => ({
        docs: [
          {
            answeredAt: '2026-12-10T10:00:00.000Z',
            attempts: [{}, {}],
            correct: true,
            exercise: 30,
            grading: 'exact',
            id: 1,
          },
          { answeredAt: '2026-12-10T10:01:00.000Z', attempts: [{}], correct: null, exercise: 31, grading: 'model-answer', id: 2 },
        ],
      })),
    })

    const results = await new PayloadGrammarProgress(learner, client).findResults(7)

    expect(results).toEqual([
      { answeredAt: new Date('2026-12-10T10:00:00.000Z'), attempts: 2, correct: true, exerciseId: 30, grading: 'exact' },
      { answeredAt: new Date('2026-12-10T10:01:00.000Z'), attempts: 1, correct: null, exerciseId: 31, grading: 'model-answer' },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'exercise-results',
        overrideAccess: false,
        pagination: false,
        user: learner,
        where: { learner: { equals: 7 } },
      }),
    )
  })

  test('an attempt is appended once, under the result row\'s lock, and becomes the latest result', async () => {
    const { client, payload, transactions } = transactionalPayloadWith()
    const progress = new PayloadGrammarProgress(learner, client)

    await progress.saveAttempt(7, { attemptId: A, correct: false, exerciseId: 30, grading: 'exact', items: [true, false] }, FIRST)

    expect(payload.find).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
    expect(payload.update).not.toHaveBeenCalled()
    const [[result, lock, append, latest]] = transactions
    // The result's row exists (two first attempts at once: the second waits on the unique index)...
    expect(result.sql).toMatch(/INSERT INTO "exercise_results"[\s\S]*ON CONFLICT \("learner_id", "exercise_id"\) DO NOTHING/)
    // ... and is held, so attempts are numbered in the order the server first receives them.
    expect(lock.sql).toMatch(/FOR UPDATE/)
    expect(append.sql).toMatch(/INSERT INTO "exercise_results_attempts"[\s\S]*MAX\("_order"\)[\s\S]*ON CONFLICT \("id"\) DO NOTHING/)
    expect(append.params).toEqual(expect.arrayContaining([A, FIRST.toISOString(), false, 1, 2]))
    expect(latest.sql).toMatch(/UPDATE "exercise_results" SET/)
    expect(latest.params).toEqual(expect.arrayContaining(['exact', FIRST.toISOString(), false, 1, 2, 5]))
  })

  test('an attempt id already kept (a save sent again) changes nothing: no second attempt, no new latest result', async () => {
    const { client, transactions } = transactionalPayloadWith({ keptAttemptIds: [A] })
    const progress = new PayloadGrammarProgress(learner, client)

    await progress.saveAttempt(7, { attemptId: A, correct: true, exerciseId: 30, grading: 'exact', items: [true] }, SECOND)

    const [statements] = transactions
    expect(statements.map(({ sql }) => sql)).not.toContainEqual(expect.stringMatching(/^\s*UPDATE "exercise_results"/))
  })

  test('two attempts at once each run in a transaction of their own, and both are kept', async () => {
    const { client, transactions } = transactionalPayloadWith()
    const progress = new PayloadGrammarProgress(learner, client)

    await Promise.all([
      progress.saveAttempt(7, { attemptId: A, correct: false, exerciseId: 30, grading: 'exact', items: [false] }, FIRST),
      progress.saveAttempt(7, { attemptId: B, correct: true, exerciseId: 30, grading: 'exact', items: [true] }, SECOND),
    ])

    expect(transactions).toHaveLength(2)
    expect(transactions.map((statements) => statements.length)).toEqual([4, 4])
  })

  test('reads the topics marked done, and marks or unmarks one', async () => {
    const find = vi
      .fn()
      .mockResolvedValueOnce({ docs: [{ topic: 3 }] })
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({ docs: [{ id: 8 }] })
    const { client, payload } = payloadWith({ find })
    const progress = new PayloadGrammarProgress(learner, client)

    expect(await progress.findDoneMarks(7)).toEqual([3])
    expect(find).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        collection: 'grammar-done-marks',
        overrideAccess: false,
        where: { and: [{ learner: { equals: 7 } }, { done: { equals: true } }] },
      }),
    )

    // Learners have no write access through the API: the server writes for the learner it checked.
    await progress.setDoneMark(7, 4, true)
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'grammar-done-marks',
        data: { done: true, learner: 7, topic: 4 },
        overrideAccess: true,
      }),
    )

    await progress.setDoneMark(7, 4, false)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'grammar-done-marks', data: { done: false }, id: 8, overrideAccess: true }),
    )
  })

  test("never touches another learner's results or marks", async () => {
    const { client, payload } = payloadWith()
    const progress = new PayloadGrammarProgress(learner, client)

    await expect(progress.findResults(99)).rejects.toThrow(/another learner/)
    await expect(progress.findDoneMarks(99)).rejects.toThrow(/another learner/)
    await expect(progress.saveAttempt(99, { attemptId: A, exerciseId: 1, grading: 'model-answer' }, new Date())).rejects.toThrow(
      /another learner/,
    )
    await expect(progress.setDoneMark(99, 1, true)).rejects.toThrow(/another learner/)
    expect(payload.find).not.toHaveBeenCalled()
  })
})
