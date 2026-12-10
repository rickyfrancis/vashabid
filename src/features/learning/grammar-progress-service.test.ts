import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { GrammarPathEngine } from './grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from './grammar-path-in-memory'
import { GrammarProgressService } from './grammar-progress-service'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'

const NOW = new Date('2026-12-10T10:00:00.000Z')
const learner = { id: 7 }

function setup() {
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
  const exercises: Record<number, 'exact' | 'model-answer'> = { 11: 'exact', 12: 'model-answer' }
  const service = new GrammarProgressService(
    () => grammar,
    async (id) => (exercises[id] ? { grading: exercises[id] } : null),
    async (slug) => (slug === 'personal-pronouns' ? 1 : null),
    () => NOW,
  )
  const load = async () =>
    grammar.load(
      await new LearningEngine({
        content: new InMemoryContentIndex([]),
        reviews: new InMemoryReviewStates(),
        vocabulary: new InMemoryVocabularyRepository(),
      }).load({ dailyNewWordLimit: 20, id: 7, kind: 'learner', options: defaultLearningSetup.options }),
    )
  return { load, progress, service }
}

describe('keeping an exercise result', () => {
  test("keeps a learner's result, graded as the exercise is graded", async () => {
    const { load, progress, service } = setup()

    expect(await service.recordResult({ exerciseId: 11, items: [true, false] }, learner)).toBe('kept')
    expect(await service.recordResult({ exerciseId: 12, items: [] }, learner)).toBe('kept')

    expect(progress.attemptsOf(7).map(({ attempt }) => attempt)).toEqual([
      { correct: false, exerciseId: 11, grading: 'exact', items: [true, false] },
      { exerciseId: 12, grading: 'model-answer' },
    ])
    expect((await load()).progressOf(1)).toEqual({ answered: 2, exactGraded: 1, exactRight: 0, exercises: 2 })
  })

  test('keeps nothing for a visitor', async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ exerciseId: 11, items: [true] }, null)).toBe('visitor')
    expect(progress.attemptsOf(7)).toEqual([])
  })

  test('refuses an exercise that is not published, and an exact result without items', async () => {
    const { progress, service } = setup()

    expect(await service.recordResult({ exerciseId: 99, items: [true] }, learner)).toBe('error')
    expect(await service.recordResult({ exerciseId: 11, items: [] }, learner)).toBe('error')
    expect(await service.recordResult({ exerciseId: 11, items: ['yes'] as never }, learner)).toBe('error')
    expect(progress.attemptsOf(7)).toEqual([])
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
