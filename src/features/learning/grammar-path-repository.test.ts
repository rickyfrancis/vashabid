import { describe, expect, test, vi } from 'vitest'

import { PayloadGrammarIndex, PayloadGrammarProgress } from './grammar-path-repository'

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
          { id: 100, topic_ids: [1, 2], word_ids: [4, 5] },
          { id: 101, topic_ids: [1], word_ids: null },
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

  test('a first attempt creates the result as the learner, who the collection stamps as its owner', async () => {
    const { client, payload } = payloadWith()
    const at = new Date('2026-12-10T10:00:00.000Z')

    await new PayloadGrammarProgress(learner, client).saveAttempt(
      7,
      { correct: false, exerciseId: 30, grading: 'exact', items: [true, false] },
      at,
    )

    const outcome = { answeredAt: at.toISOString(), correct: false, itemsRight: 1, itemsTotal: 2 }
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'exercise-results',
        data: { ...outcome, attempts: [outcome], exercise: 30, grading: 'exact' },
        overrideAccess: false,
        user: learner,
      }),
    )
  })

  test('a retry replaces the latest result and adds to the attempts', async () => {
    const earlier = { answeredAt: '2026-12-10T10:00:00.000Z', correct: false, itemsRight: 0, itemsTotal: 1 }
    const { client, payload } = payloadWith({
      find: vi.fn(async () => ({ docs: [{ attempts: [{ ...earlier, id: 'row1' }], id: 5 }] })),
    })
    const at = new Date('2026-12-10T10:05:00.000Z')

    await new PayloadGrammarProgress(learner, client).saveAttempt(
      7,
      { correct: true, exerciseId: 30, grading: 'exact', items: [true] },
      at,
    )

    const outcome = { answeredAt: at.toISOString(), correct: true, itemsRight: 1, itemsTotal: 1 }
    expect(payload.create).not.toHaveBeenCalled()
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'exercise-results',
        data: { ...outcome, attempts: [{ ...earlier, id: 'row1' }, outcome], grading: 'exact' },
        id: 5,
        overrideAccess: false,
        user: learner,
      }),
    )
  })

  test('a model answer is answered, not graded', async () => {
    const { client, payload } = payloadWith()
    const at = new Date('2026-12-10T10:00:00.000Z')

    await new PayloadGrammarProgress(learner, client).saveAttempt(7, { exerciseId: 31, grading: 'model-answer' }, at)

    const outcome = { answeredAt: at.toISOString(), correct: false, itemsRight: null, itemsTotal: null }
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { ...outcome, attempts: [outcome], exercise: 31, grading: 'model-answer' } }),
    )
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

    await progress.setDoneMark(7, 4, true)
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'grammar-done-marks', data: { done: true, topic: 4 }, user: learner }),
    )

    await progress.setDoneMark(7, 4, false)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'grammar-done-marks', data: { done: false }, id: 8, user: learner }),
    )
  })

  test("never touches another learner's results or marks", async () => {
    const { client, payload } = payloadWith()
    const progress = new PayloadGrammarProgress(learner, client)

    await expect(progress.findResults(99)).rejects.toThrow(/another learner/)
    await expect(progress.findDoneMarks(99)).rejects.toThrow(/another learner/)
    await expect(progress.saveAttempt(99, { exerciseId: 1, grading: 'model-answer' }, new Date())).rejects.toThrow(
      /another learner/,
    )
    await expect(progress.setDoneMark(99, 1, true)).rejects.toThrow(/another learner/)
    expect(payload.find).not.toHaveBeenCalled()
  })
})
