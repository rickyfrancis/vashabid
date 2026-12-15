import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { completeCardSets } from './card-sets'
import { LearningEngine } from './engine'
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

async function setup(inVocabulary: number[] = [FAHREN, MACHEN, SEHEN], verbs = presentForms) {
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
  const content = new InMemoryContentIndex(words)
  const facts = new InMemoryCardFacts([])
  const scheduler = new FakeScheduler()
  const review = new ReviewEngine({
    cards,
    content,
    facts,
    presentForms: new InMemoryPresentForms(verbs),
    scheduler,
    vocabulary,
  })
  return { cards, facts, learning: new LearningEngine({ content, reviews: cards, vocabulary }), review, scheduler, vocabulary }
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

/** Introduces the vocabulary (first session), then brings its form cards (second session, a minute later). */
async function inReview(verbs?: PresentForms[]) {
  const made = await setup(undefined, verbs)
  await made.review.start(learner(), NOW)
  await made.review.start(learner(), new Date(NOW.getTime() + MINUTE))
  return made
}

const LATER = new Date(NOW.getTime() + 2 * MINUTE)

describe('which verbs, in which order', () => {
  test('in the order the verbs came into review, then by rank', async () => {
    const { review, vocabulary } = await setup([WACHSEN, GEBEN])
    await review.start(formCardsOff(), new Date(NOW.getTime() - 3 * DAY))
    // Two more the next day: sehen added before fahren, both introduced at once.
    for (const [index, wordId] of [SEHEN, FAHREN].entries()) {
      await vocabulary.add(LEARNER_ID, {
        addedAt: new Date(NOW.getTime() - 2 * DAY - MINUTE + index),
        addedHow: 'added-from-page',
        known: false,
        retired: false,
        wordId,
      })
    }
    await review.start(formCardsOff(), new Date(NOW.getTime() - 2 * DAY))

    const { cards } = await review.start(learner({ dailyNewFormCardLimit: 3 }), NOW)

    expect(formCardsOf(cards)).toEqual([WACHSEN, GEBEN, FAHREN])
  })

  test('known, retired and hidden words get none, and take no slot', async () => {
    const vulgar = words.map((word) => (word.id === SEHEN ? { ...word, usageLabels: ['vulgar' as const] } : word))
    const { cards, facts, review, scheduler, vocabulary } = await setup([FAHREN, SEHEN, WACHSEN, GEBEN])
    await review.start(formCardsOff(), NOW)
    await vocabulary.markKnown(LEARNER_ID, FAHREN)
    vocabulary.removeWhere(LEARNER_ID, WACHSEN, () => true)
    await vocabulary.add(LEARNER_ID, { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: true, wordId: WACHSEN })
    const hiding = new ReviewEngine({
      cards,
      content: new InMemoryContentIndex(vulgar),
      facts,
      presentForms: new InMemoryPresentForms(presentForms),
      scheduler,
      vocabulary,
    })
    const hides = learner(
      { dailyNewFormCardLimit: 1 },
      { options: { ...defaultLearningSetup.options, batchPath: false, hideVulgarAndOffensiveWords: true } },
    )

    const session = await hiding.start(hides, LATER)

    expect(formCardsOf(session.cards)).toEqual([GEBEN])
    expect((await cards.findFormCards(LEARNER_ID)).map((card) => card.wordId)).toEqual([GEBEN])
  })
})

describe('when form cards come up', () => {
  test('switched off they are hidden and keep their schedules; switched on again they are back as they were', async () => {
    const { cards, review } = await inReview()
    const before = await cards.findFormCards(LEARNER_ID)

    const off = await review.start(formCardsOff(), LATER)
    expect(formCardsOf(off.cards)).toEqual([])
    expect((await review.preview(formCardsOff(), LATER)).dueCards).toBe(3)

    const on = await review.start(learner(), LATER)
    expect(formCardsOf(on.cards)).toEqual([FAHREN, SEHEN])
    expect(await cards.findFormCards(LEARNER_ID)).toEqual(before)
  })

  test('a form card retires with its verb, and comes back with it', async () => {
    const { review, vocabulary } = await inReview()
    const entry = (await vocabulary.findEntry(LEARNER_ID, FAHREN))!

    vocabulary.removeWhere(LEARNER_ID, FAHREN, () => true)
    await vocabulary.add(LEARNER_ID, { ...entry, retired: true })
    expect(formCardsOf((await review.start(learner(), LATER)).cards)).toEqual([SEHEN])

    vocabulary.removeWhere(LEARNER_ID, FAHREN, () => true)
    await vocabulary.add(LEARNER_ID, entry)
    expect(formCardsOf((await review.start(learner(), LATER)).cards)).toEqual([FAHREN, SEHEN])
  })

  test('a verb a later import leaves without a present change takes its card out, in the preview too', async () => {
    const verbs = [...presentForms]
    const { review } = await inReview(verbs)

    verbs.splice(0, 1)

    expect(formCardsOf((await review.start(learner(), LATER)).cards)).toEqual([SEHEN])
    // Three meaning cards and one form card.
    expect((await review.preview(learner(), LATER)).dueCards).toBe(4)
  })
})

describe('the learning stage', () => {
  test("a form card doesn't count: a word is learnt by its other cards, and its introduction is theirs", async () => {
    const { cards, learning, scheduler } = await inReview()
    const meaning = (await cards.findDue(LEARNER_ID, LATER)).find((card) => card.wordId === FAHREN && card.cardType === 'meaning')!
    const remembered = { ...scheduler.next(meaning.scheduling, 'easy', LATER), stability: 30 }
    await cards.recordAnswer(LEARNER_ID, {
      after: remembered,
      before: meaning.scheduling,
      cardId: meaning.id,
      rating: 'easy',
      reviewedAt: LATER,
      wordId: FAHREN,
    })

    const state = await learning.load(learner())

    // The form card, new, is at stability 0.
    expect(state.entryOf(FAHREN)?.stage).toBe('learnt')
    expect(state.vocabularyByStage()).toMatchObject({ learning: 2, learnt: 1 })
  })

  test('completing card sets makes no form card', async () => {
    const { cards, facts, review, scheduler } = await setup()
    await review.start(formCardsOff(), NOW)

    await completeCardSets({ cards, facts, scheduler }, LEARNER_ID, [FAHREN, SEHEN], LATER)
    await review.start(learner({ dailyNewFormCardLimit: 1 }), LATER)
    await review.start(learner({ dailyNewFormCardLimit: 1 }), new Date(LATER.getTime() + MINUTE))

    expect((await cards.findFormCards(LEARNER_ID)).map((card) => card.wordId)).toEqual([FAHREN])
  })
})
