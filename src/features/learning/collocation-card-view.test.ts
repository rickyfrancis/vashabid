import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { CollocationPair } from './collocation-cards'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewWordContent } from './review-view-model'
import type { LearnerContext } from './types'

// A collocation card as the review screen shows it (#88): the pair with one
// word gapped, using the pattern text #25 imports; the answer is the gapped
// word, with its case.

const NOW = new Date('2026-12-01T09:00:00.000Z')

const learner: Extract<LearnerContext, { kind: 'learner' }> = {
  dailyNewWordLimit: 20,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options },
  review: { ...defaultReviewCardOptions, collocationCards: true },
}

const content = (id: number, lemma: string, wordType: string, headword = lemma): ReviewWordContent => ({
  englishMeanings: [],
  examples: [],
  gender: null,
  headword,
  id,
  lemma,
  meanings: [],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: lemma.toLowerCase(),
  verb: null,
  wordType,
})

const published = [
  content(1, 'Angst', 'noun', 'die Angst'),
  content(2, 'haben', 'verb'),
  content(3, 'vor', 'preposition'),
  content(4, 'tun', 'verb'),
]

const base = { count: 10, example: null, grammaticalCase: null, kind: 'collocation' as const, phrase: null, score: null }

async function cardFor(pair: CollocationPair) {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(
    7,
    published.map(({ id }) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: true, retired: false, wordId: id })),
  )
  const collocations = new InMemoryCollocationPairs([pair])
  const engine = new ReviewEngine({
    cards: new InMemoryReviewCards(),
    collocations,
    content: new InMemoryContentIndex(published.map(({ id }) => ({ batch: 1, id, rank: Number(id) }))),
    facts: new InMemoryCardFacts([]),
    scheduler: new FakeScheduler(),
    vocabulary,
  })
  const words = {
    async findWords(ids: readonly (number | string)[]) {
      return published.filter((entry) => ids.map(Number).includes(Number(entry.id)))
    },
  }
  const service = new ReviewService(engine, words, () => NOW, { collocations })
  const { cards } = await service.start(learner)
  expect(cards).toHaveLength(1)
  return cards[0]
}

describe('a collocation card', () => {
  test("a fixed preposition: the noun's pattern text with the preposition gapped; the answer is the preposition and its case", async () => {
    const card = await cardFor({
      ...base,
      example: { english: 'He is afraid of the dog.', german: 'Er hat Angst vor dem Hund.' },
      grammaticalCase: 'dative',
      kind: 'fixed-preposition',
      partnerId: 3,
      partnerWordType: 'preposition',
      pattern: null,
      phrase: 'die Angst vor + Dat',
      wordId: 1,
      wordType: 'noun',
    })

    expect(card).toEqual({
      answer: 'vor',
      cardType: 'collocation',
      example: { english: 'He is afraid of the dog.', german: 'Er hat Angst vor dem Hund.' },
      grammaticalCase: 'dative',
      id: 1,
      prompt: 'die Angst ___',
      reps: 0,
      slug: 'vor',
      wordId: 1,
    })
  })

  test('a verb and its object without a phrase: the object, then the verb gapped', async () => {
    const card = await cardFor({ ...base, partnerId: 1, partnerWordType: 'noun', pattern: 'verb-object', wordId: 2, wordType: 'verb' })

    expect(card).toMatchObject({ answer: 'haben', grammaticalCase: null, prompt: 'Angst ___', slug: 'haben' })
  })

  test("a collocation's phrase keeps its words around the gap", async () => {
    const card = await cardFor({
      ...base,
      partnerId: 1,
      partnerWordType: 'noun',
      pattern: 'verb-prep-noun',
      phrase: 'mit der Angst tun',
      wordId: 4,
      wordType: 'verb',
    })

    expect(card).toMatchObject({ answer: 'tun', prompt: 'mit der Angst ___' })
  })
})
