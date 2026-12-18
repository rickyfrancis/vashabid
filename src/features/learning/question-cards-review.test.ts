import { expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultExamCardOptions, defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryContentIndex, InMemoryExamPhrases, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import { ReviewEngine } from './review-engine'

// Question cards (#152) are reviewed in the exam area's tab "Leben in Deutschland", never in the review of words.

const NOW = new Date('2026-12-18T09:00:00.000Z')
const LEARNER_ID = 7

test('a due question card never comes up in the review, even where its question has the id of a word in review', async () => {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  await vocabulary.addMany(LEARNER_ID, [{ addedAt: new Date('2026-12-01T00:00:00Z'), addedHow: 'added-from-page', known: false, retired: false, wordId: 1 }])
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([{ batch: 1, id: 1, rank: 1 }]),
    examPhrases: new InMemoryExamPhrases([]),
    facts: new InMemoryCardFacts([]),
    scheduler,
    vocabulary,
  })
  const learner = {
    dailyNewWordLimit: 5,
    id: LEARNER_ID,
    kind: 'learner' as const,
    options: { ...defaultLearningSetup.options, batchPath: false },
    review: { ...defaultReviewCardOptions, exam: defaultExamCardOptions },
  }
  await engine.start(learner, NOW)
  await cards.addMany(LEARNER_ID, [{ cardType: 'question', createdAt: NOW, scheduling: scheduler.initialState(NOW), wordId: 1 }])

  const session = await engine.start(learner, new Date(NOW.getTime() + 60_000))
  expect(session.cards.map(({ cardType }) => cardType)).not.toContain('question')
  expect(session.cards.length).toBeGreaterThan(0)
})
