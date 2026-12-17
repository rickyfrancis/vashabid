import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPatternAdjectives,
  InMemoryPatternNouns,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewWordContent } from './review-view-model'
import { declined } from './test-support/pattern-adjectives'
import { patternNoun } from './test-support/pattern-nouns'
import type { LearnerContext, WordId } from './types'

// A pattern card about an adjective's ending as the review screen gets it (#95).

const NOW = new Date('2026-12-17T09:00:00.000Z')
const PATTERN = 'adjective:mixed:dative:masculine'

const content = (id: WordId): ReviewWordContent => ({
  englishMeanings: [],
  examples: [],
  gender: id === 35 ? null : 'der',
  headword: id === 35 ? 'gut' : 'der Hund',
  id,
  lemma: id === 35 ? 'gut' : 'Hund',
  meanings: [{ englishGloss: null, englishTerms: [id === 35 ? 'good' : 'dog'], meaningId: 'a' }],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: id === 35 ? 'gut' : 'der-hund',
  verb: null,
  wordType: id === 35 ? 'adjective' : 'noun',
})

const learner: Extract<LearnerContext, { kind: 'learner' }> = {
  dailyNewWordLimit: 0,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, formCards: true },
}

async function setup(published: readonly WordId[] = [1, 35]) {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(7, [{ addedAt: NOW, addedHow: 'added-from-page', known: true, retired: false, wordId: 1 }])
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  await cards.addMany(7, [{ adjectiveId: 35, cardType: 'pattern', createdAt: NOW, pattern: PATTERN, scheduling: scheduler.initialState(NOW), wordId: 1 }])
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([1, 35].map((id) => ({ batch: 1, id, rank: id }))),
    facts: new InMemoryCardFacts([]),
    patternAdjectives: new InMemoryPatternAdjectives([declined(35, 'gut')]),
    patternNouns: new InMemoryPatternNouns([patternNoun(1, 'der', ['der Hund', 'den Hund', 'dem Hund', 'des Hunds'], null)]),
    scheduler,
    vocabulary,
  })
  const findWords = async (ids: readonly WordId[]) => ids.filter((id) => published.includes(id)).map(content)
  return { cards, service: new ReviewService(engine, { findWords }, () => NOW) }
}

describe('an adjective pattern card on the review screen', () => {
  test('brings the question and both words’ English and word pages, and not the form it asks', async () => {
    const { cards, service } = await setup()
    const session = await service.start(learner)

    const [{ id }] = await cards.findFormCards(7)
    expect(session.cards).toEqual([
      {
        adjective: { headword: 'gut', id: 35, meanings: ['good'], slug: 'gut' },
        cardType: 'pattern',
        id,
        meanings: ['dog'],
        noun: 'der Hund',
        question: { adjective: 'gut', article: 'einem', declension: 'mixed', grammaticalCase: 'dative', introduction: 'mit', noun: 'Hund', plural: false },
        reps: 0,
        slug: 'der-hund',
        wordId: 1,
      },
    ])
    expect(JSON.stringify(session)).not.toMatch(/guten|accepted|adjective:mixed/)
  })

  test('is left out when its noun or its adjective is no longer published', async () => {
    for (const published of [[1], [35]]) expect((await (await setup(published)).service.start(learner)).cards).toEqual([])
  })

  test('is graded for the pair it was shown with', async () => {
    const { service } = await setup()
    const [card] = (await service.start(learner)).cards
    const shown = { adjectiveId: 35, cardId: card.id, reps: 0, typed: ['guten'], wordId: 1 }

    expect(await service.check(learner, { ...shown, adjectiveId: 36 })).toEqual({ status: 'not-found' })
    expect(await service.check(learner, { ...shown, adjectiveId: undefined })).toEqual({ status: 'not-found' })
    expect(await service.check(learner, shown)).toEqual({ forms: [{ accepted: ['guten'], right: true }], status: 'right' })
    expect(await service.answer(learner, { ...shown, rating: 'good' })).toEqual({ status: 'answered' })
  })
})
