import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { GrammarPathEngine } from './grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from './grammar-path-in-memory'
import { MAX_ANSWER_LENGTH } from '@/features/grammar/exercises/grading'
import { exerciseOf } from '@/features/grammar/exercises/test-support'
import { GrammarProgressService } from './grammar-progress-service'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'

const NOW = new Date('2026-12-10T10:00:00.000Z')
const ATTEMPT_A = '6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90'
const ATTEMPT_B = '0d9e8f7a-6b5c-4d3e-8f2a-1b0c9d8e7f60'
/** A distinct attempt id per answer sent. */
const attempt = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const learner = { id: 7 }

function setup() {
  const clock = { now: NOW }
  const progress = new InMemoryGrammarProgress()
  const grammar = new GrammarPathEngine({
    grammar: new InMemoryGrammarIndex([
      {
        exercises: [
          { grading: 'exact', id: 11 },
          { grading: 'model-answer', id: 12 },
        ],
        firstBatch: 1,
        id: 1,
        prerequisites: [],
        sentences: [],
      },
    ]),
    progress,
  })
  const exercises = {
    11: exerciseOf({ answers: [{ accepted: ['den'] }, { accepted: ['dem', 'diesem'] }], id: 11, prompt: 'Ich sehe ___ Wolf mit ___ Hut.' }),
    12: exerciseOf({ grading: 'model-answer', id: 12 }),
  } as const
  const service = new GrammarProgressService(
    () => grammar,
    async (id) => exercises[id as keyof typeof exercises] ?? null,
    async (slug) => (slug === 'personal-pronouns' ? 1 : null),
    () => clock.now,
  )
  const load = async () =>
    grammar.load(
      await new LearningEngine({
        content: new InMemoryContentIndex([]),
        reviews: new InMemoryReviewStates(),
        vocabulary: new InMemoryVocabularyRepository(),
      }).load({ dailyNewWordLimit: 20, id: 7, kind: 'learner', options: defaultLearningSetup.options }),
    )
  return { clock, load, progress, service }
}

describe('keeping an exercise result', () => {
  test("keeps a learner's answer, graded here as the exercise is graded", async () => {
    const { load, progress, service } = setup()

    expect(await service.recordResult({ attemptId: attempt(1), exerciseId: 11, given: { blanks: ['den', 'der'] } }, learner)).toBe('kept')
    expect(await service.recordResult({ attemptId: attempt(2), exerciseId: 12, given: { blanks: ['irgendwas'] } }, learner)).toBe('kept')

    expect(progress.attemptsOf(7).map(({ attempt }) => attempt)).toEqual([
      { attemptId: attempt(1), correct: false, exerciseId: 11, grading: 'exact', items: [true, false] },
      { attemptId: attempt(2), exerciseId: 12, grading: 'model-answer' },
    ])
    expect((await load()).progressOf(1)).toEqual({ answered: 2, exactGraded: 1, exactRight: 0, exercises: 2 })
  })

  test('a save sent again after it was kept (its answer lost on the way back) is kept once', async () => {
    const { load, progress, service } = setup()
    const answer = { attemptId: ATTEMPT_A, exerciseId: 11, given: { blanks: ['den', 'dem'] } }

    expect(await service.recordResult(answer, learner)).toBe('kept')
    expect(await service.recordResult(answer, learner)).toBe('kept')

    expect(progress.attemptsOf(7)).toHaveLength(1)
    expect((await load()).resultOf(11)).toEqual(expect.objectContaining({ attempts: 1 }))
  })

  test('an older answer sent again after a newer one was kept never replaces it, nor moves its time', async () => {
    const { clock, load, progress, service } = setup()
    const older = { attemptId: ATTEMPT_A, exerciseId: 11, given: { blanks: ['der', 'dem'] } }
    const newer = { attemptId: ATTEMPT_B, exerciseId: 11, given: { blanks: ['den', 'dem'] } }

    clock.now = new Date('2026-12-10T10:00:00.000Z')
    await service.recordResult(older, learner)
    clock.now = new Date('2026-12-10T10:01:00.000Z')
    await service.recordResult(newer, learner)
    // Whatever the browser's clock says, it is not asked: the server's first receipt orders the attempts.
    clock.now = new Date('2026-12-10T10:02:00.000Z')
    const resentWithAClockAhead = { ...older, answeredAt: '2030-01-01T00:00:00.000Z' }
    expect(await service.recordResult(resentWithAClockAhead, learner)).toBe('kept')

    expect((await load()).resultOf(11)).toEqual(
      expect.objectContaining({ answeredAt: new Date('2026-12-10T10:01:00.000Z'), attempts: 2, correct: true }),
    )
    expect(progress.attemptsOf(7).map(({ at }) => at.toISOString())).toEqual([
      '2026-12-10T10:00:00.000Z',
      '2026-12-10T10:01:00.000Z',
    ])
  })

  test('refuses, for good, an answer without an attempt id', async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ exerciseId: 11, given: { blanks: ['den', 'dem'] } }, learner)).toBe('invalid')
    expect(await service.recordResult({ attemptId: 'not-an-id', exerciseId: 11, given: { blanks: ['den', 'dem'] } }, learner)).toBe('invalid')
    expect(progress.attemptsOf(7)).toEqual([])
  })

  test('keeps nothing for a visitor', async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ attemptId: attempt(5), exerciseId: 11, given: { blanks: ['den', 'dem'] } }, null)).toBe('visitor')
    expect(progress.attemptsOf(7)).toEqual([])
  })

  test("never keeps the browser's verdict: a verdict without an answer is refused, for good", async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ attemptId: attempt(6), exerciseId: 11, given: { correct: true } }, learner)).toBe('invalid')
    expect(await service.recordResult({ attemptId: attempt(7), exerciseId: 11, given: undefined }, learner)).toBe('invalid')
    expect(progress.attemptsOf(7)).toEqual([])
  })

  test('refuses, for good, an exercise that is not published and an answer that does not fit the exercise', async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ attemptId: attempt(8), exerciseId: 99, given: { blanks: ['den'] } }, learner)).toBe('invalid')
    expect(await service.recordResult({ attemptId: attempt(9), exerciseId: 11, given: { blanks: ['den'] } }, learner)).toBe('invalid')
    expect(await service.recordResult({ attemptId: attempt(10), exerciseId: 11, given: { choice: 'den' } }, learner)).toBe('invalid')
    expect(await service.recordResult({ attemptId: attempt(11), exerciseId: 11, given: { blanks: ['den', 7] } }, learner)).toBe('invalid')
    expect(progress.attemptsOf(7)).toEqual([])
  })

  test('keeps an answer as long as a blank takes, and refuses a longer one for good', async () => {
    const { progress, service } = setup()
    const longest = 'x'.repeat(MAX_ANSWER_LENGTH)

    expect(await service.recordResult({ attemptId: attempt(12), exerciseId: 12, given: { blanks: [longest] } }, learner)).toBe('kept')
    expect(await service.recordResult({ attemptId: attempt(13), exerciseId: 12, given: { blanks: [`${longest}x`] } }, learner)).toBe('invalid')
    expect(progress.attemptsOf(7)).toHaveLength(1)
  })
})

describe('mark done / not done', () => {
  test("stores the learner's mark on the topic its page names", async () => {
    const { load, service } = setup()

    expect(await service.setDone({ done: true, slug: 'personal-pronouns' }, learner)).toBe('done')
    expect((await load()).isDone(1)).toBe(true)

    expect(await service.setDone({ done: false, slug: 'personal-pronouns' }, learner)).toBe('not-done')
    expect((await load()).isDone(1)).toBe(false)
  })

  test('a visitor is asked to sign up; an unknown topic is an error', async () => {
    const { service } = setup()

    expect(await service.setDone({ done: true, slug: 'personal-pronouns' }, null)).toBe('visitor')
    expect(await service.setDone({ done: true, slug: 'nope' }, learner)).toBe('error')
  })
})
