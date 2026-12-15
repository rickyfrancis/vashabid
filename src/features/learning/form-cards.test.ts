import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import type { PresentForms } from './form-cards'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import type { ReviewCard } from './review-types'
import type { IndexWord, LearnerContext } from './types'

// Form cards (#93), at the review engine's seam: in-memory repositories, the
// fake scheduler, a fixed clock.

const NOW = new Date('2026-12-01T09:00:00.000Z')
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const FAHREN = 1
const MACHEN = 2
const SEHEN = 3
const WACHSEN = 4
const GEBEN = 5

/** Ranks in the order of the ids; 6 to 30 are words without a present change. */
const words: IndexWord[] = Array.from({ length: 30 }, (_, index) => ({ batch: 1, id: index + 1, rank: index + 1 }))

/** Wörter's du and er/sie/es forms of the verbs with a present change; machen has none. */
const presentForms: PresentForms[] = [
  { accepted: [['fährst'], ['fährt']], wordId: FAHREN },
  { accepted: [['siehst'], ['sieht']], wordId: SEHEN },
  { accepted: [['wächst', 'wachst'], ['wächst', 'wachst']], wordId: WACHSEN },
  { accepted: [['gibst'], ['gibt']], wordId: GEBEN },
]

function learner(review: Partial<ReviewCardOptions> = {}, overrides: Partial<Learner> = {}): Learner {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options, batchPath: false },
    review: { ...defaultReviewCardOptions, dailyNewFormCardLimit: 5, formCards: true, ...review },
    ...overrides,
  }
}

const formCardsOff = (overrides: Partial<Learner> = {}) => learner({ formCards: false }, overrides)

async function setup(inVocabulary: number[] = [FAHREN, MACHEN, SEHEN]) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  await vocabulary.addMany(
    LEARNER_ID,
    inVocabulary.map((wordId, index) => ({
      addedAt: new Date(NOW.getTime() - 30 * DAY + index),
      addedHow: 'added-from-page' as const,
      known: false,
      retired: false,
      wordId,
    })),
  )
  const review = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex(words),
    facts: new InMemoryCardFacts([]),
    presentForms: new InMemoryPresentForms(presentForms),
    scheduler: new FakeScheduler(),
    vocabulary,
  })
  return { cards, review, vocabulary }
}

const formCardsOf = (cards: ReviewCard[]) =>
  cards.filter((card) => card.cardType === 'present-forms').map((card) => card.wordId)

describe('form cards', () => {
  test('a verb with a present change gets one form card once it is in review; other words never get one', async () => {
    const { review } = await setup()

    const introducing = await review.start(learner(), NOW)
    const next = await review.start(learner(), new Date(NOW.getTime() + MINUTE))
    const again = await review.start(learner(), new Date(NOW.getTime() + 2 * MINUTE))

    // The first session introduces the three words; machen has no present change.
    expect(formCardsOf(introducing.cards)).toEqual([])
    expect(formCardsOf(next.cards)).toEqual([FAHREN, SEHEN])
    expect(formCardsOf(again.cards)).toEqual([FAHREN, SEHEN])
    expect(next.cards.filter((card) => card.cardType === 'present-forms').every((card) => card.scheduling.state === 'new')).toBe(true)
  })

  test('none with the option off', async () => {
    const { cards, review } = await setup()

    await review.start(formCardsOff(), NOW)
    const next = await review.start(formCardsOff(), new Date(NOW.getTime() + MINUTE))

    expect(formCardsOf(next.cards)).toEqual([])
    expect(await cards.findFormCards(LEARNER_ID)).toEqual([])
  })
})
