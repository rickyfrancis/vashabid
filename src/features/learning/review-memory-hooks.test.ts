import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { InMemoryMemoryHooks } from '@/features/memory-hooks/in-memory'
import { MemoryHookService } from '@/features/memory-hooks/service'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewCardType } from './review-types'
import type { ReviewWordContent } from './review-view-model'
import type { LearnerContext } from './types'

// Memory hooks and gender images on review cards (#86): part of a word
// card's answer, whatever the card asks; none on a collocation card.

const NOW = new Date('2026-12-01T09:00:00.000Z')

type Learner = Extract<LearnerContext, { kind: 'learner' }>
const learner: Learner = {
  dailyNewWordLimit: 1,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options },
  review: { ...defaultReviewCardOptions, collocationCards: true, formCards: true },
}

const word = (id: number, lemma: string, overrides: Partial<ReviewWordContent> = {}): ReviewWordContent => ({
  englishMeanings: [lemma],
  examples: [],
  gender: null,
  headword: lemma,
  id,
  lemma,
  meanings: [],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: lemma.toLowerCase(),
  verb: null,
  wordType: 'noun',
  ...overrides,
})
const published = [
  word(1, 'Angst', { gender: 'die', plural: 'Ängste' }),
  word(2, 'haben', { wordType: 'verb' }),
  word(3, 'Leute', { gender: 'die', pluralOnly: true }),
]

const english = { keyword: 'angst', scene: 'Full of angst, you shake with fear.' }
const hooks = new InMemoryMemoryHooks({
  editors: [
    { english, word: 1 },
    { english: { keyword: 'harbour' }, word: 2 },
  ],
  learners: [
    { keyword: 'have', learner: 7, word: 2 },
    { keyword: 'private to another learner', learner: 8, word: 1 },
  ],
})

async function cardsOf(entries: { cardType: ReviewCardType; partnerId?: number; wordId: number }[], as: Learner = learner) {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(
    7,
    published.map(({ id }) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: false, retired: false, wordId: id })),
  )
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  await cards.addMany(
    7,
    entries.map(({ cardType, partnerId, wordId }) => ({
      cardType,
      createdAt: new Date('2026-11-01T09:00:00.000Z'),
      gapped: partnerId ? ('partner' as const) : null,
      partnerId: partnerId ?? null,
      scheduling: scheduler.initialState(new Date('2026-11-01T09:00:00.000Z')),
      wordId,
    })),
  )
  const collocations = new InMemoryCollocationPairs([
    { count: 10, example: null, grammaticalCase: null, kind: 'collocation', partnerId: 2, partnerWordType: 'verb', pattern: 'verb-object', phrase: 'Angst haben', score: null, wordId: 1, wordType: 'noun' },
  ])
  const engine = new ReviewEngine({
    cards,
    collocations,
    content: new InMemoryContentIndex(published.map(({ id }) => ({ batch: 1, id: Number(id), rank: Number(id) }))),
    facts: new InMemoryCardFacts([]),
    presentForms: new InMemoryPresentForms([{ accepted: [['hast'], ['hat']], wordId: 2 }]),
    scheduler,
    vocabulary,
  })
  const content = {
    findWords: async (ids: readonly (number | string)[]) => published.filter(({ id }) => ids.map(Number).includes(Number(id))),
  }
  const service = new ReviewService(engine, content, () => NOW, { collocations, memoryHooks: new MemoryHookService(hooks) })
  return (await service.start(as)).cards.filter((card) =>
    entries.some((entry) => entry.cardType === card.cardType && entry.wordId === card.wordId),
  )
}

describe('memory hooks on review cards', () => {
  test.each(['meaning', 'gender-and-plural'] as const)(
    "a %s card's answer has its word's hook and gender image",
    async (cardType) => {
      const [card] = await cardsOf([{ cardType, wordId: 1 }])

      expect(card).toMatchObject({
        cardType,
        genderImage: { gender: 'feminine' },
        memoryHook: { english, kind: 'editors' },
      })
    },
  )

  test("a principal-parts card has the learner's own hook before the editors', and no gender image", async () => {
    const [card] = await cardsOf([{ cardType: 'principal-parts', wordId: 2 }])

    expect(card).toMatchObject({ memoryHook: { keyword: 'have', kind: 'own' } })
    expect(card).not.toHaveProperty('genderImage')
  })

  test("a form card has its verb's hook and no gender image", async () => {
    const [card] = await cardsOf([{ cardType: 'present-forms', wordId: 2 }])

    expect(card).toMatchObject({ cardType: 'present-forms', memoryHook: { keyword: 'have', kind: 'own' } })
    expect(card).not.toHaveProperty('genderImage')
  })

  test('a collocation card has neither: its gapped word is not the card’s word', async () => {
    const [card] = await cardsOf([{ cardType: 'collocation', partnerId: 2, wordId: 1 }])

    expect(card).toMatchObject({ cardType: 'collocation' })
    expect(card).not.toHaveProperty('memoryHook')
    expect(card).not.toHaveProperty('genderImage')
  })

  test('a word without a hook has none, and a plural-only noun no gender image', async () => {
    const [card] = await cardsOf([{ cardType: 'meaning', wordId: 3 }])

    expect(card).not.toHaveProperty('memoryHook')
    expect(card).not.toHaveProperty('genderImage')
  })

  test('with the gender images switched off, the hook stays', async () => {
    const [card] = await cardsOf([{ cardType: 'meaning', wordId: 1 }], { ...learner, genderImages: false })

    expect(card).toHaveProperty('memoryHook')
    expect(card).not.toHaveProperty('genderImage')
  })
})
