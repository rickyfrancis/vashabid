import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewWordContent } from './review-view-model'
import type { LearnerContext } from './types'

// A form card as the review screen gets it (#93): what it asks, never the answer.

const NOW = new Date('2026-12-01T09:00:00.000Z')

const helfen: ReviewWordContent = {
  englishMeanings: [],
  examples: [],
  gender: null,
  headword: 'helfen',
  id: 1,
  lemma: 'helfen',
  meanings: [
    { englishGloss: null, englishTerms: ['help', 'assist'], meaningId: 'a' },
    { englishGloss: 'be useful', englishTerms: [], meaningId: 'b' },
  ],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: 'helfen',
  verb: null,
  wordType: 'verb',
}

const learner: Extract<LearnerContext, { kind: 'learner' }> = {
  dailyNewWordLimit: 20,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, formCards: true },
}

describe('a form card on the review screen', () => {
  test('brings the infinitive, its English and the word page, and not the forms it asks', async () => {
    const vocabulary = new InMemoryVocabularyRepository()
    await vocabulary.add(7, { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId: 1 })
    const cards = new InMemoryReviewCards()
    const engine = new ReviewEngine({
      cards,
      content: new InMemoryContentIndex([{ batch: 1, id: 1, rank: 1 }]),
      facts: new InMemoryCardFacts([]),
      presentForms: new InMemoryPresentForms([{ accepted: [['hilfst'], ['hilft']], wordId: 1 }]),
      scheduler: new FakeScheduler(),
      vocabulary,
    })
    const service = new ReviewService(engine, { findWords: async () => [helfen] }, () => NOW)
    await service.start(learner)

    const session = await service.start(learner)

    const [form] = await cards.findFormCards(7)
    expect(session.cards.find((card) => card.cardType === 'present-forms')).toEqual({
      cardType: 'present-forms',
      id: form.id,
      infinitive: 'helfen',
      meanings: ['help, assist', 'be useful'],
      reps: 0,
      slug: 'helfen',
      wordId: 1,
    })
    expect(JSON.stringify(session)).not.toMatch(/hilf/)
  })
})
