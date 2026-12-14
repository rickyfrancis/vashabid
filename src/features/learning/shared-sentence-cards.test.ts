import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import type { CollocationPair } from './collocation-cards'
import { FakeScheduler } from './fake-scheduler'
import { createFsrsScheduler } from './fsrs-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryHiddenWords,
  InMemoryReviewCards,
  InMemorySharedSentences,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { MeaningCardView, ReviewCardView, ReviewExample, ReviewWordContent } from './review-view-model'
import type { SchedulerProvider } from './scheduler'
import type { SharedSentence } from './shared-sentences'
import type { LearnerContext } from './types'

// Shared-sentence cards (#88, option 1), through the review service with
// in-memory repositories, the fake scheduler and a fixed clock.

const NOW = new Date('2026-12-01T09:00:00.000Z')
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

// Words: Angst (1) and haben (2) are being learnt; ich (3) and der (6) are known;
// Hunger (4) is not in the vocabulary; vor (5) is being learnt.
const lemmas: Record<number, string> = { 1: 'Angst', 2: 'haben', 3: 'ich', 4: 'Hunger', 5: 'vor', 6: 'der' }
const learning = [1, 2, 5]
const known = [3, 6]

const sentenceWords: SentenceWord[] = Object.entries(lemmas).map(([id, lemma]) => ({
  headword: lemma,
  id: Number(id),
  linkable: true,
  slug: lemma.toLowerCase(),
}))

/** A sentence with its token links: each [text, word id or null]; spaces between tokens, a full stop at the end. */
function sentence(id: number, ownerWordId: number, tokens: [string, null | number][], order = 0): SharedSentence {
  let at = 0
  const links = tokens.map(([text, word]) => {
    const link = { end: at + text.length, start: at, word }
    at += text.length + 1
    return link
  })
  const germanSentence = `${tokens.map(([text]) => text).join(' ')}.`
  return {
    englishTranslation: `${germanSentence} (en)`,
    germanSentence,
    id,
    kind: 'learner-sentence',
    meaningId: `${ownerWordId}-m1`,
    order,
    ownerWordId,
    tokenLinks: links,
  }
}

const ichHabeAngst = sentence(10, 2, [['Ich', 3], ['habe', 2], ['Angst', 1]])
const ichHabeHunger = sentence(11, 2, [['Ich', 3], ['habe', 2], ['Hunger', 4], ['und', null], ['Angst', 1]])
const angstVorDer = sentence(12, 5, [['Angst', 1], ['vor', 5], ['der', 6]], 5)
const threeLearning = sentence(14, 1, [['Ich', 3], ['habe', 2], ['Angst', 1], ['vor', 5]])
const ichAngst = sentence(13, 1, [['Ich', 3], ['Angst', 1]], 9)

const content = (id: number, examples: ReviewExample[] = []): ReviewWordContent => ({
  englishMeanings: [`${lemmas[id]} (en)`],
  examples,
  gender: null,
  headword: lemmas[id],
  id,
  lemma: lemmas[id],
  meanings: [{ englishGloss: `${lemmas[id]} (en)`, englishTerms: [], meaningId: `${id}-m1` }],
  plural: null,
  pluralOnly: false,
  singularOnly: false,
  slug: lemmas[id].toLowerCase(),
  verb: null,
  wordType: 'noun',
})

function learner(review: Partial<ReviewCardOptions> = {}): Learner {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options },
    review: { ...defaultReviewCardOptions, sharedSentenceCards: true, ...review },
  }
}

async function setup({
  hidden = [] as number[],
  hiddenImportKeys = [] as string[],
  pairs = [] as CollocationPair[],
  scheduler = new FakeScheduler() as SchedulerProvider,
  sentences = [ichHabeAngst],
  usual = {} as Record<number, ReviewExample[]>,
  words = learning,
}: {
  hidden?: number[]
  hiddenImportKeys?: string[]
  pairs?: CollocationPair[]
  scheduler?: SchedulerProvider
  sentences?: SharedSentence[]
  /** Each word's own examples, for the usual example. */
  usual?: Record<number, ReviewExample[]>
  words?: number[]
} = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  await vocabulary.addMany(LEARNER_ID, [
    ...words.map((wordId, index) => ({
      addedAt: new Date(NOW.getTime() - DAY + index * MINUTE),
      addedHow: 'added-from-page' as const,
      known: false,
      retired: false,
      wordId,
    })),
    ...known.map((wordId) => ({ addedAt: NOW, addedHow: 'starting-batch' as const, known: true, retired: false, wordId })),
  ])
  const collocations = new InMemoryCollocationPairs(pairs)
  const engine = new ReviewEngine({
    cards,
    collocations,
    content: new InMemoryContentIndex(Object.keys(lemmas).map((id) => ({ batch: 1, id: Number(id), rank: Number(id) }))),
    facts: new InMemoryCardFacts([]),
    scheduler,
    vocabulary,
  })
  const wordContent = {
    async findWords(ids: readonly (number | string)[]) {
      return ids.map((id) => content(Number(id), usual[Number(id)]))
    },
  }
  let now = NOW
  const service = new ReviewService(engine, wordContent, () => now, {
    collocations,
    hiddenWords: new InMemoryHiddenWords(hiddenImportKeys),
    sentences: new InMemorySharedSentences(
      sentences,
      sentenceWords.map((word) => (hidden.includes(Number(word.id)) ? { ...word, usageLabels: ['vulgar'] } : word)),
    ),
  })
  return {
    at: (time: Date) => {
      now = time
    },
    cards,
    service,
  }
}

const meaningCards = (cards: ReviewCardView[]) => cards.filter((card): card is MeaningCardView => card.cardType === 'meaning')

/** A sentence as the card shows it: the gap as ___, the card's own word in [brackets] when shown. */
const shown = (card: MeaningCardView) =>
  card.example?.segments.map((segment) => (segment.gap ? '___' : segment.current ? `[${segment.text}]` : segment.text)).join('')

describe('shared-sentence cards', () => {
  test('two words being learnt share a comprehensible sentence: the first card shows it, the tested word gapped', async () => {
    const { service } = await setup()

    const [angst] = meaningCards((await service.start(learner())).cards)

    expect(angst).toMatchObject({ exampleId: 10, headword: 'Angst', wordId: 1 })
    expect(shown(angst)).toBe('Ich habe ___.')
    expect(angst.example).toMatchObject({ english: 'Ich habe Angst. (en)', german: 'Ich habe Angst.' })
    // The other word stays visible, a link to its page.
    expect(angst.example?.segments).toContainEqual({ headword: 'haben', slug: 'haben', text: 'habe' })
  })

  test('sibling rule: the card that shares the sentence stays out of the same UTC day; the next day it shows it, its due date unchanged', async () => {
    const { at, cards, service } = await setup()

    const first = meaningCards((await service.start(learner())).cards)
    expect(first.map((card) => card.wordId)).toEqual([1, 5])
    const haben = (await cards.findDue(LEARNER_ID, NOW)).find((card) => card.wordId === 2)!

    // Answered today; a later session the same day still leaves haben out.
    const angst = first[0]
    expect(
      await service.answer(learner(), { cardId: angst.id, example: 10, rating: 'good', reps: 0, wordId: 1 }),
    ).toEqual({ status: 'answered' })
    at(new Date(NOW.getTime() + 10 * 60 * MINUTE))
    expect(meaningCards((await service.start(learner())).cards).map((card) => card.wordId)).toEqual([5])

    at(new Date(NOW.getTime() + DAY))
    const nextDay = meaningCards((await service.start(learner())).cards)
    const habenCard = nextDay.find((card) => card.wordId === 2)!
    expect(shown(habenCard)).toBe('Ich ___ Angst.')
    expect((await cards.findCard(LEARNER_ID, haben.id))?.scheduling.due).toEqual(haben.scheduling.due)
  })

  test('a sentence with another unknown word, or two other words being learnt, is not shown: the card keeps its usual example', async () => {
    const { service } = await setup({ sentences: [ichHabeHunger, threeLearning] })

    const [angst] = meaningCards((await service.start(learner())).cards)

    expect(angst).toMatchObject({ example: null, exampleId: null, wordId: 1 })
  })

  test("a pair #25 links comes before a plain co-occurrence", async () => {
    const angstVor: CollocationPair = {
      count: 120,
      example: null,
      grammaticalCase: 'dative',
      kind: 'fixed-preposition',
      partnerId: 5,
      partnerWordType: 'preposition',
      pattern: null,
      phrase: 'die Angst vor + Dat',
      score: null,
      wordId: 1,
      wordType: 'noun',
    }
    const { service } = await setup({ pairs: [angstVor], sentences: [ichHabeAngst, angstVorDer] })

    const [angst] = meaningCards((await service.start(learner())).cards)

    expect(angst.exampleId).toBe(12)
    expect(shown(angst)).toBe('___ vor der.')
  })

  test('sentence rotation: after a successful answer the next one is another comprehensible sentence; after again the same', async () => {
    const { at, service } = await setup({ sentences: [ichHabeAngst, ichAngst], words: [1, 2] })
    const [angst] = meaningCards((await service.start(learner())).cards)
    expect(angst.exampleId).toBe(10)

    await service.answer(learner(), { cardId: angst.id, example: 10, rating: 'hard', reps: 0, wordId: 1 })
    at(new Date(NOW.getTime() + 2 * DAY))
    const rotated = meaningCards((await service.start(learner())).cards).find((card) => card.wordId === 1)!
    expect(rotated.exampleId).toBe(13)
    expect(shown(rotated)).toBe('Ich [Angst].')

    await service.answer(learner(), { cardId: rotated.id, example: 13, rating: 'again', reps: 1, wordId: 1 })
    at(new Date(NOW.getTime() + 2 * DAY + 15 * MINUTE))
    const again = meaningCards((await service.start(learner())).cards).find((card) => card.wordId === 1)!
    expect(again.exampleId).toBe(13)
  })

  test('with the option off, a meaning card is what it always was', async () => {
    const { service } = await setup()

    const [angst] = meaningCards((await service.start(learner({ sharedSentenceCards: false }))).cards)

    expect(angst).toEqual({
      cardType: 'meaning',
      example: null,
      headword: 'Angst',
      id: 1,
      meanings: ['Angst (en)'],
      reps: 0,
      slug: 'angst',
      wordId: 1,
    })
  })

  test("with the option off, an answer's example is not kept", async () => {
    const { cards, service } = await setup()
    const off = learner({ sharedSentenceCards: false })
    const [angst] = meaningCards((await service.start(off)).cards)

    await service.answer(off, { cardId: angst.id, example: 10, rating: 'good', reps: 0, wordId: 1 })

    expect((await cards.findCard(LEARNER_ID, angst.id))?.lastExample).toBeUndefined()
  })

  test('a sentence with a hidden word is not shown while the learner hides vulgar and offensive words', async () => {
    const { service } = await setup({ hidden: [3] })
    const hiding = { ...learner(), options: { ...defaultLearningSetup.options, hideVulgarAndOffensiveWords: true } }

    const [angst] = meaningCards((await service.start(hiding)).cards)

    expect(angst).toMatchObject({ example: null, exampleId: null, wordId: 1 })
  })

  test('sibling rule over a day: a sentence a card showed earlier that day stays taken after the card moves on', async () => {
    // The real FSRS scheduler: Hard on a new card brings it back within minutes.
    const { at, service } = await setup({ scheduler: await createFsrsScheduler(), sentences: [ichHabeAngst, ichAngst], words: [1, 2] })

    const [angst] = meaningCards((await service.start(learner())).cards)
    expect(angst.exampleId).toBe(10)
    await service.answer(learner(), { cardId: angst.id, example: 10, rating: 'hard', reps: 0, wordId: 1 })

    // Back the same day, it moves on to its other sentence, and is answered Easy (due days later).
    at(new Date(NOW.getTime() + 10 * MINUTE))
    const back = meaningCards((await service.start(learner())).cards).find((card) => card.wordId === 1)!
    expect(back.exampleId).toBe(13)
    await service.answer(learner(), { cardId: back.id, example: 13, rating: 'easy', reps: 1, wordId: 1 })

    // Later that day haben's card would show "Ich habe Angst.", which Angst's card showed this morning.
    at(new Date(NOW.getTime() + 12 * 60 * MINUTE))
    expect(meaningCards((await service.start(learner())).cards).map((card) => card.wordId)).toEqual([])
    at(new Date(NOW.getTime() + DAY))
    expect(meaningCards((await service.start(learner())).cards).map((card) => card.wordId)).toEqual([2])
  })
})

describe('the review page', () => {
  test("counts what a session brings: a card the sibling rule leaves out today isn't counted as due", async () => {
    const { at, service } = await setup()
    const [angst] = meaningCards((await service.start(learner())).cards)
    await service.answer(learner(), { cardId: angst.id, example: 10, rating: 'good', reps: 0, wordId: 1 })

    // Later that day: haben's card (its sentence shown this morning) and vor's are due; only vor's comes up.
    at(new Date(NOW.getTime() + 10 * 60 * MINUTE))
    const preview = await service.preview(learner())
    const session = await service.start(learner())

    expect(preview).toMatchObject({ dueCards: 1, newWords: 0 })
    expect(session.cards).toHaveLength(preview.dueCards)
  })
})

describe("a collocation card's example (#88)", () => {
  // Angst haben, its example holding a third word the learner hides.
  const angstHaben: CollocationPair = {
    count: 1687,
    example: { english: 'I am damn scared.', german: 'Ich habe verdammt Angst.', words: ['ich|pronoun', 'verdammt|adjective'] },
    grammaticalCase: null,
    kind: 'collocation',
    partnerId: 1,
    partnerWordType: 'noun',
    pattern: 'verb-object',
    phrase: null,
    score: null,
    wordId: 2,
    wordType: 'verb',
  }
  const hiding = (hideVulgarAndOffensiveWords: boolean): Learner => ({
    ...learner({ collocationCards: true, sharedSentenceCards: false }),
    options: { ...defaultLearningSetup.options, hideVulgarAndOffensiveWords },
  })
  const collocationCard = (cards: ReviewCardView[]) => cards.find((card) => card.cardType === 'collocation')

  test('is hidden when a word in it is one the learner hides; the pair and the answer stay', async () => {
    const { service } = await setup({ hiddenImportKeys: ['verdammt|adjective'], pairs: [angstHaben], words: [1, 2] })

    expect(collocationCard((await service.start(hiding(true))).cards)).toMatchObject({
      answer: 'haben',
      example: null,
      prompt: 'Angst ___',
    })
  })

  test('shows with the option off, without the words it holds', async () => {
    const { service } = await setup({ hiddenImportKeys: ['verdammt|adjective'], pairs: [angstHaben], words: [1, 2] })

    expect(collocationCard((await service.start(hiding(false))).cards)).toMatchObject({
      example: { english: 'I am damn scared.', german: 'Ich habe verdammt Angst.' },
    })
    expect(collocationCard((await service.start(hiding(false))).cards)?.example).not.toHaveProperty('words')
  })
})

describe('the usual example (a fallback) under the sibling rule', () => {
  // Angst's own example, which doesn't link Angst (it shows a compound the import linked to a
  // known word, der standing in): no candidate for Angst's card, which shows it as its usual
  // example; for haben's card it is a candidate.
  const unlinked = sentence(20, 1, [['Ich', 3], ['habe', 2], ['Angsthasen', 6]])
  const usualOfAngst: ReviewExample = {
    englishTranslation: unlinked.englishTranslation,
    germanSentence: unlinked.germanSentence,
    id: 20,
    kind: 'learner-sentence',
    meaningId: '1-m1',
    order: 0,
    otherWordsMaxBatch: 1,
    segments: [{ text: unlinked.germanSentence }],
  }

  test('a fallback shown earlier in the session is not then chosen for another card; the fallback card is never left out', async () => {
    const { service } = await setup({ sentences: [unlinked], usual: { 1: [usualOfAngst] }, words: [1, 2] })

    const shown = meaningCards((await service.start(learner())).cards)

    // Angst's card shows its usual example, naming it so the answer records it; haben's card waits.
    expect(shown.map((card) => [card.wordId, card.exampleId, card.example?.german])).toEqual([[1, 20, 'Ich habe Angsthasen.']])
    expect(await service.preview(learner())).toMatchObject({ dueCards: 1 })
  })

  test('answered, it counts as shown today: later that day another card does not choose it', async () => {
    const { at, service } = await setup({ sentences: [unlinked], usual: { 1: [usualOfAngst] }, words: [1, 2] })
    const [angst] = meaningCards((await service.start(learner())).cards)
    await service.answer(learner(), { cardId: angst.id, example: 20, rating: 'good', reps: 0, wordId: 1 })

    at(new Date(NOW.getTime() + 10 * 60 * MINUTE))
    expect(meaningCards((await service.start(learner())).cards).map((card) => card.wordId)).toEqual([])
    at(new Date(NOW.getTime() + DAY))
    expect(meaningCards((await service.start(learner())).cards).map((card) => [card.wordId, card.exampleId])).toEqual([[2, 20]])
  })
})

describe('a sentence is its text', () => {
  // Wörter imports a sentence once per word: the same text under Angst (15) and under haben (10).
  const ichHabeAngstForAngst = sentence(15, 1, [['Ich', 3], ['habe', 2], ['Angst', 1]])

  test('the same text under two words being learnt is one sentence: both cards never show it the same day', async () => {
    const { service } = await setup({ sentences: [ichHabeAngst, ichHabeAngstForAngst], words: [1, 2] })

    const shown = meaningCards((await service.start(learner())).cards)

    // Angst's card shows its own row; haben's card, whose own row has the same text, is left out.
    expect(shown.map((card) => [card.wordId, card.exampleId])).toEqual([[1, 15]])
  })

  test("rotation doesn't take the duplicate for another sentence", async () => {
    const { at, service } = await setup({ sentences: [ichHabeAngst, ichHabeAngstForAngst, ichAngst], words: [1, 2] })
    const [angst] = meaningCards((await service.start(learner())).cards)
    expect(angst.exampleId).toBe(15)

    await service.answer(learner(), { cardId: angst.id, example: 15, rating: 'good', reps: 0, wordId: 1 })
    at(new Date(NOW.getTime() + 3 * DAY))
    const next = meaningCards((await service.start(learner())).cards).find((card) => card.wordId === 1)!

    expect(next.exampleId).toBe(13)
  })
})

