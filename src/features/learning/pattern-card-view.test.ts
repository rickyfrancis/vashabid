import { describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPatternNouns,
  InMemoryReviewCards,
  InMemorySharedSentences,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewWordContent } from './review-view-model'
import { patternNoun } from './test-support/pattern-nouns'
import type { LearnerContext, WordId } from './types'

// A pattern card as the review screen gets it (#94): the question, never the answer.

const NOW = new Date('2026-12-10T09:00:00.000Z')

const nouns = ['Hund', 'Tisch', 'Stuhl'].map((lemma, index) =>
  patternNoun(index + 1, 'der', [`der ${lemma}`, `den ${lemma}`, `dem ${lemma} / dem ${lemma}e`, `des ${lemma}s`], null),
)
const content = (id: WordId): ReviewWordContent => ({
  englishMeanings: [],
  examples: [],
  gender: 'der',
  headword: `der W${id}`,
  id,
  lemma: `W${id}`,
  meanings: [{ englishGloss: null, englishTerms: [`meaning ${id}`], meaningId: 'a' }],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: `der-w${id}`,
  verb: null,
  wordType: 'noun',
})

const learner = (review: Partial<ReviewCardOptions> = {}): Extract<LearnerContext, { kind: 'learner' }> => ({
  dailyNewWordLimit: 20,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, formCards: true, ...review },
})

async function setup(published: readonly WordId[] = [1, 2, 3]) {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(
    7,
    nouns.map(({ wordId }) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: true, retired: false, wordId })),
  )
  const cards = new InMemoryReviewCards()
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([1, 2, 3].map((id) => ({ batch: 1, id, rank: id }))),
    facts: new InMemoryCardFacts([]),
    patternNouns: new InMemoryPatternNouns(nouns),
    // Always the first noun that fits.
    random: () => 0,
    scheduler: new FakeScheduler(),
    vocabulary,
  })
  const findWords = async (ids: readonly WordId[]) => ids.filter((id) => published.includes(id)).map(content)
  const forWords = vi.fn(async () => new Map())
  const service = new ReviewService(engine, { findWords }, () => NOW, {
    memoryHooks: { forWords },
    sentences: new InMemorySharedSentences([], []),
  })
  return { cards, forWords, service }
}

describe('a pattern card on the review screen', () => {
  test('brings the question, the noun’s English and word page, and not the form it asks', async () => {
    const { cards, service } = await setup()

    const session = await service.start(learner())

    const [first, , third] = await cards.findFormCards(7)
    expect(session.cards).toHaveLength(5)
    expect(session.cards[0]).toEqual({
      cardType: 'pattern',
      id: first.id,
      meanings: ['meaning 1'],
      question: { articleKind: 'definite', grammaticalCase: 'accusative', noun: 'der Hund', plural: false, preposition: 'für' },
      reps: 0,
      slug: 'der-w1',
      wordId: 1,
    })
    expect(session.cards[2]).toMatchObject({ id: third.id, question: { grammaticalCase: 'dative', preposition: 'mit' } })
    expect(JSON.stringify(session)).not.toMatch(/\b(den|dem|des|einen|einem|eines) |accepted|article:/)
  })

  test('has no memory hook or gender image: it is not about its noun', async () => {
    const { forWords, service } = await setup()

    await service.start(learner())

    expect(forWords).toHaveBeenCalledWith([], expect.anything(), expect.anything())
  })

  test('is left out when its noun is no longer published', async () => {
    const { service } = await setup([])

    expect((await service.start(learner())).cards).toEqual([])
  })

  test('counts in the preview with shared-sentence cards on, as the session shows it', async () => {
    const { service } = await setup()
    const who = learner({ sharedSentenceCards: true })

    expect(await service.preview(who)).toEqual({ dueCards: 0, newFormCards: 5, newWords: 0 })
    expect((await service.start(who)).cards.map((card) => card.cardType)).toEqual(Array(5).fill('pattern'))
    expect(await service.preview(who)).toEqual({ dueCards: 5, newFormCards: 0, newWords: 0 })
  })

  test('takes one typed answer and shows every right one once graded', async () => {
    const { service } = await setup()
    const [, , dative] = (await service.start(learner())).cards
    const asShown = { cardId: dative.id, reps: 0, wordId: dative.wordId }

    expect(await service.check(learner(), { ...asShown, typed: ['dem Hunde'] })).toEqual({
      forms: [{ accepted: ['dem Hund', 'dem Hunde'], right: true }],
      status: 'right',
    })
    expect(await service.answer(learner(), { ...asShown, rating: 'easy', typed: ['dem Hunde'] })).toEqual({ status: 'answered' })
  })
})
