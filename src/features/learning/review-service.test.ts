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
      { cardType: 'meaning', example: null, headword: 'ja', id: 1, meanings: ['ja (en)'], reps: 0, slug: 'ja', wordId: 1 },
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
        { englishTranslation: 'How are you?', germanSentence: 'Wie geht es Ihnen?', kind: 'example', meaningId: 'how', order: 1, otherWordsMaxBatch: 4, segments: [{ text: 'Wie geht es Ihnen?' }] },
        { englishTranslation: 'You are like me.', germanSentence: 'Du bist wie ich.', kind: 'example', meaningId: 'like', order: 2, otherWordsMaxBatch: 1, segments: [{ text: 'Du bist wie ich.' }] },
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

  test("the article's card in a first session: an example whose meaning the answer names", async () => {
    // The seed fixture's "der / die / das": Wörter gives its first meaning (the
    // article) no English; nothing is in a known batch on the first day.
    const meaning = (meaningId: string, englishGloss: null | string, englishTerms: string[] = []) => ({
      englishGloss,
      englishTerms,
      meaningId,
    })
    const example = (germanSentence: string, meaningId: null | string, order: number, otherWordsMaxBatch: number) => ({
      englishTranslation: `${germanSentence} (en)`,
      germanSentence,
      kind: order < 5 ? 'learner-sentence' : 'dictionary-example',
      meaningId,
      order,
      otherWordsMaxBatch,
      segments: [{ text: germanSentence }],
    })
    const article: ReviewWordContent = {
      ...word(1, 'der / die / das'),
      englishMeanings: ['the', 'that', 'who', 'which', 'she', 'they', 'he', 'him', 'that one', 'the one'],
      examples: [
        example('Das ist sie.', '4c0447670b9a7955', 0, 1),
        example('Sie hat die und ich nicht.', null, 1, 1),
        example('Du bist der eine.', '4c0447670b9a7955', 2, 1),
        example('Er hat mich zu dem gemacht, was ich bin.', null, 3, 1),
        example('Ich bin das.', null, 4, 1),
        example('Der hat es getan!', '5cb6a7fd867f4957', 5, 1),
        example('Ich kenne einen Mann, der das kann.', 'f232bdea91d44ee3', 6, 2),
        example('Der Mann war es!', '32955f834c13f761', 7, 1),
        example('Der Mann ist hübsch.', '11edaf4b5a699f22', 8, 5),
        example('Die Frau hält das Kind an der Hand.', '11edaf4b5a699f22', 9, 3),
        example('Das Essen hat heute sehr lecker geschmeckt.', '11edaf4b5a699f22', 10, 17),
      ],
      meanings: [
        meaning('11edaf4b5a699f22', null),
        meaning('5cb6a7fd867f4957', 'him, he (in informal speech not necessarily emphasizing anything)', ['he', 'him']),
        meaning('f232bdea91d44ee3', 'who; that; which', ['who', 'which', 'that']),
        meaning('4e996de404fa5ce0', null),
        meaning('f5f9339242cd586d', null, ['that one']),
        meaning('08f8e1b8f47b78fc', null, ['that one']),
        meaning('b7cdd396d1fbc6c4', 'nominative masculine singular definite article, the'),
        meaning('32955f834c13f761', 'that', ['that']),
        meaning('4c0447670b9a7955', 'the one, him', ['the one', 'him']),
      ],
      wordType: 'article',
    }
    // Batch 1 holds more words than today's limit: no batch is known yet.
    const { service } = setup(
      [article],
      [1, 2, 3].map((id) => ({ batch: 1, id, rank: id })),
    )

    const [card] = (await service.start(learner)).cards

    expect(card).toMatchObject({
      cardType: 'meaning',
      example: { english: 'Das ist sie. (en)', german: 'Das ist sie.' },
      meanings: ['the one, him', 'he, him', 'who, which, that'],
    })
  })

  test('previews what a session would bring', async () => {
    const { service } = setup()

    expect(await service.preview(learner)).toEqual({ dueCards: 0, newWords: 2 })
  })

  test('previews a session later in the day, with the cards that are due by then (#136)', async () => {
    const { service } = setup()
    const [card] = (await service.start(learner)).cards
    await service.answer(learner, { cardId: card.id, rating: 'again', reps: 0, wordId: card.wordId })

    const { dueCards } = await service.preview(learner)
    expect((await service.preview(learner, new Date('2100-01-01T00:00:00Z'))).dueCards).toBe(dueCards + 1)
  })

  test('says when the next cards come, as a session at that time would have them (#136)', async () => {
    const { cards, service } = setup([word(1, 'ja'), word(2, 'nein')])
    // New words come as soon as a new UTC day has begun.
    const tomorrow = new Date('2100-01-01T20:00:00Z')
    expect(await service.nextCardsAt(learner, tomorrow)).toEqual(new Date('2100-01-01T00:00:00Z'))

    const [card, ...others] = (await service.start(learner)).cards
    await service.answer(learner, { cardId: card.id, rating: 'again', reps: 0, wordId: card.wordId })
    for (const other of others) await service.answer(learner, { cardId: other.id, rating: 'easy', reps: 0, wordId: other.wordId })
    const dues = (await cards.findDue(learner.id, tomorrow)).map(({ scheduling }) => scheduling.due.getTime())
    expect(await service.nextCardsAt(learner, new Date(Math.min(...dues) - 1))).toBeNull()
    expect(await service.nextCardsAt(learner, new Date(Math.min(...dues)))).toEqual(new Date(Math.min(...dues)))
  })

  test('answers a card, once', async () => {
    const { cards, service } = setup()
    const [card] = (await service.start(learner)).cards

    expect(card.wordId).toBe(1)
    const answer = { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }
    expect(await service.answer(learner, answer)).toEqual({ status: 'answered' })
    expect(await service.answer(learner, answer)).toEqual({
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
      // The word the card was shown for is part of an answer (#41).
      { cardId: 1, rating: 'good', reps: 0 },
    ]) {
      expect(await service.answer(learner, input)).toEqual({ status: 'error' })
    }
    expect(cards.logOf(7)).toEqual([])
  })
})
