import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryContentIndex, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { ReviewWordContent } from './review-view-model'
import type { LearnerContext } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')

const learner: Extract<LearnerContext, { kind: 'learner' }> = {
  dailyNewWordLimit: 2,
  id: 7,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: true },
}

const word = (id: number, headword: string): ReviewWordContent => ({
  englishMeanings: [`${headword} (en)`],
  examples: [],
  gender: null,
  headword,
  id,
  lemma: headword,
  meanings: [],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: headword,
  verb: null,
  wordType: 'adverb',
})

function setup(
  published = [word(1, 'ja')],
  index = [
    { batch: 1, id: 1, rank: 1 },
    { batch: 1, id: 2, rank: 2 },
  ],
) {
  const cards = new InMemoryReviewCards()
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex(index),
    facts: new InMemoryCardFacts([]),
    scheduler: new FakeScheduler(),
    vocabulary: new InMemoryVocabularyRepository(),
  })
  const content = {
    async findWords(ids: readonly (number | string)[]) {
      return published.filter((entry) => ids.map(Number).includes(Number(entry.id)))
    },
  }
  return { cards, service: new ReviewService(engine, content, () => NOW) }
}

describe('ReviewService', () => {
  test("starts a session with each card's view; a card whose word is no longer published is left out", async () => {
    const { service } = setup()

    const session = await service.start(learner)

    expect(session.cards).toEqual([
      { cardType: 'meaning', example: null, headword: 'ja', id: 1, meanings: ['ja (en)'], reps: 0, slug: 'ja' },
    ])
  })

  test("a meaning card's answer always names the meaning its example shows, first", async () => {
    // Wörter's "wie": its first meanings ("how", "how", "as, when") have no
    // example the learner can read yet; "Du bist wie ich." is the example of
    // a later meaning, "like".
    const wie: ReviewWordContent = {
      ...word(1, 'wie'),
      englishMeanings: [],
      examples: [
        { englishTranslation: 'How are you?', germanSentence: 'Wie geht es Ihnen?', kind: 'example', meaningId: 'how', order: 1, otherWordsMaxBatch: 4 },
        { englishTranslation: 'You are like me.', germanSentence: 'Du bist wie ich.', kind: 'example', meaningId: 'like', order: 2, otherWordsMaxBatch: 1 },
      ],
      meanings: [
        { englishGloss: 'how', englishTerms: [], meaningId: 'how' },
        { englishGloss: null, englishTerms: ['how'], meaningId: 'how-much' },
        { englishGloss: null, englishTerms: ['as', 'when'], meaningId: 'as' },
        { englishGloss: null, englishTerms: [], meaningId: 'empty' },
        { englishGloss: 'like', englishTerms: [], meaningId: 'like' },
      ],
    }
    // The learner finishes batch 1 today, so they know batch 1.
    const { service } = setup(
      [wie],
      [
        { batch: 1, id: 1, rank: 1 },
        { batch: 1, id: 2, rank: 2 },
        { batch: 2, id: 3, rank: 3 },
      ],
    )

    const [card] = (await service.start(learner)).cards

    expect(card).toMatchObject({
      cardType: 'meaning',
      example: { english: 'You are like me.', german: 'Du bist wie ich.' },
      meanings: ['like', 'how', 'how'],
    })
  })

  test('previews what a session would bring', async () => {
    const { service } = setup()

    expect(await service.preview(learner)).toEqual({ dueCards: 0, newWords: 2 })
  })

  test('answers a card, once', async () => {
    const { cards, service } = setup()
    const [card] = (await service.start(learner)).cards

    expect(await service.answer(learner, { cardId: card.id, rating: 'good', reps: 0 })).toEqual({ status: 'answered' })
    expect(await service.answer(learner, { cardId: card.id, rating: 'good', reps: 0 })).toEqual({
      status: 'already-answered',
    })
    expect(cards.logOf(7)).toHaveLength(1)
  })

  test('refuses an answer that is not one', async () => {
    const { cards, service } = setup()
    await service.start(learner)

    for (const input of [
      null,
      { cardId: 1, rating: 'perfect', reps: 0 },
      { cardId: 1, rating: 'good', reps: -1 },
      { cardId: 1, rating: 'good', reps: 0.5 },
      { cardId: '', rating: 'good', reps: 0 },
    ]) {
      expect(await service.answer(learner, input)).toEqual({ status: 'error' })
    }
    expect(cards.logOf(7)).toEqual([])
  })
})
