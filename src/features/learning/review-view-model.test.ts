import { describe, expect, test } from 'vitest'

import type { ReviewCard } from './review-types'
import { toReviewCardView, type ReviewWordContent } from './review-view-model'

const scheduling = {
  difficulty: 0,
  due: new Date('2026-12-01T09:00:00.000Z'),
  elapsedDays: 0,
  lapses: 0,
  lastReview: null,
  learningStep: 0,
  reps: 0,
  scheduledDays: 0,
  stability: 0,
  state: 'new' as const,
}

const card = (cardType: ReviewCard['cardType'], wordId = 81): ReviewCard => ({
  cardType,
  createdAt: scheduling.due,
  id: 3,
  scheduling: { ...scheduling, reps: 2 },
  wordId,
})

const content = (overrides: Partial<ReviewWordContent> = {}): ReviewWordContent => ({
  englishMeanings: [],
  examples: [],
  gender: null,
  headword: 'der Mann',
  id: 81,
  lemma: 'Mann',
  meanings: [],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: 'der-mann',
  verb: null,
  wordType: 'noun',
  ...overrides,
})

const mann = content({
  examples: [
    {
      englishTranslation: 'He is a clever man.',
      germanSentence: 'Er ist ein kluger Mann.',
      kind: 'dictionary-example',
      meaningId: 'man',
      order: 0,
      otherWordsMaxBatch: 11,
      segments: [{ text: 'Er ist ein kluger Mann.' }],
    },
  ],
  gender: 'der',
  meanings: [
    { englishGloss: 'man, male human being', englishTerms: ['man', 'male human being'], meaningId: 'man' },
    { englishGloss: null, englishTerms: ['husband'], meaningId: 'married' },
    { englishGloss: 'a gloss only', englishTerms: [], meaningId: 'third' },
    { englishGloss: null, englishTerms: ['fourth'], meaningId: 'fourth' },
  ],
  plural: 'Männer',
})

describe('a review card as the review screen shows it', () => {
  test('a meaning card: the headword and an example; then up to three meanings in English and the translation', () => {
    expect(toReviewCardView(card('meaning'), mann, 0)).toEqual({
      cardType: 'meaning',
      example: {
        english: 'He is a clever man.',
        german: 'Er ist ein kluger Mann.',
        segments: [{ text: 'Er ist ein kluger Mann.' }],
      },
      headword: 'der Mann',
      id: 3,
      meanings: ['man, male human being', 'husband', 'a gloss only'],
      reps: 2,
      slug: 'der-mann',
      wordId: 81,
    })
  })

  test("when the example's meaning has no English, the word's English answers for it, first", () => {
    const article = content({
      englishMeanings: ['the', 'that', 'who', 'which', 'she'],
      examples: [
        {
          englishTranslation: 'The woman holds the child by the hand.',
          germanSentence: 'Die Frau hält das Kind an der Hand.',
          kind: 'dictionary-example',
          meaningId: 'the',
          order: 9,
          otherWordsMaxBatch: 3,
          segments: [{ text: 'Die Frau hält das Kind an der Hand.' }],
        },
      ],
      headword: 'der / die / das',
      meanings: [
        { englishGloss: null, englishTerms: [], meaningId: 'the' },
        { englishGloss: null, englishTerms: ['he', 'him'], meaningId: 'he' },
        { englishGloss: null, englishTerms: ['who', 'which', 'that'], meaningId: 'who' },
      ],
    })

    expect(toReviewCardView(card('meaning'), article, 0)).toMatchObject({
      example: { german: 'Die Frau hält das Kind an der Hand.' },
      meanings: ['the, that, who', 'he, him', 'who, which, that'],
    })
  })

  test("a meaning card of a word without meanings shows its English meanings, and no example when it has none", () => {
    const view = toReviewCardView(card('meaning'), content({ englishMeanings: ['bread'], headword: 'das Brot' }), 0)

    expect(view).toMatchObject({ example: null, headword: 'das Brot', meanings: ['bread'] })
  })

  test('a gender-and-plural card: the lemma; then the noun with its article and its plural', () => {
    expect(toReviewCardView(card('gender-and-plural'), mann, 0)).toEqual({
      cardType: 'gender-and-plural',
      gender: 'der Mann',
      id: 3,
      lemma: 'Mann',
      plural: 'die Männer',
      reps: 2,
      slug: 'der-mann',
      wordId: 81,
    })
  })

  test('asks only the gender of a noun without a plural', () => {
    const okay = content({ gender: 'das', headword: 'das Okay', lemma: 'Okay', plural: 'Okays', singularOnly: true })

    expect(toReviewCardView(card('gender-and-plural'), okay, 0)).toMatchObject({ gender: 'das Okay', plural: null })
  })

  test("a principal-parts card: the infinitive; then the present, Präteritum and perfect with its auxiliary", () => {
    const gehen = content({
      headword: 'gehen',
      lemma: 'gehen',
      slug: 'gehen',
      verb: { auxiliaries: ['sein'], partizip2: 'gegangen', praeteritum: 'ging', present3sg: 'geht' },
      wordType: 'verb',
    })

    expect(toReviewCardView(card('principal-parts'), gehen, 0)).toEqual({
      cardType: 'principal-parts',
      id: 3,
      infinitive: 'gehen',
      partizip2: 'ist gegangen',
      praeteritum: 'ging',
      present3sg: 'geht',
      reps: 2,
      slug: 'gehen',
      wordId: 81,
    })
  })

  test('a perfect with haben, or with no auxiliary known', () => {
    const verb = (auxiliaries: string[]) =>
      content({ lemma: 'machen', verb: { auxiliaries, partizip2: 'gemacht', praeteritum: 'machte', present3sg: null }, wordType: 'verb' })

    expect(toReviewCardView(card('principal-parts'), verb(['haben', 'sein']), 0)).toMatchObject({ partizip2: 'hat gemacht', present3sg: null })
    expect(toReviewCardView(card('principal-parts'), verb([]), 0)).toMatchObject({ partizip2: 'gemacht' })
  })
})
