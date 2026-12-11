import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryReviewCards,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { RetiredWords, type WordIdentity } from './retired-words'
import { InMemoryRetiredWords, InMemoryWordLookup } from './retired-words-in-memory'
import type { CardFacts } from './review-types'
import type { IndexWord, LearnerContext, VocabularyEntry } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const learner: Learner = {
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: true },
}

function wordsIn(batches: number, perBatch = 10): IndexWord[] {
  return Array.from({ length: batches * perBatch }, (_, index) => ({
    batch: Math.floor(index / perBatch) + 1,
    id: index + 1,
    rank: index + 1,
  }))
}

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'batch-path', known: false, retired: false, wordId, ...overrides }
}

describe("retired words leave the engine's answers", () => {
  test('a retired word counts for no batch progress, so its batch stays the current batch', async () => {
    const vocabulary = new InMemoryVocabularyRepository()
    for (let id = 1; id <= 10; id += 1) await vocabulary.add(LEARNER_ID, entry(id, { known: true, retired: id === 4 }))
    const engine = new LearningEngine({
      content: new InMemoryContentIndex(wordsIn(2)),
      reviews: new InMemoryReviewStates(),
      vocabulary,
    })

    const state = await engine.load(learner)

    expect(state.progressOf(1)).toEqual({ batch: 1, inVocabulary: 9, learnt: 9, total: 10 })
    expect(state.currentBatch()).toBe(1)
    // Its entry is still there, so the batch path does not offer the word again.
    expect(state.todaysNewWords(NOW).map(({ word }) => word.id)).toEqual(
      Array.from({ length: 10 }, (_, index) => index + 11),
    )
  })
})

/**
 * Words by lemma and part of speech (the import key). Archived: erfahren
 * (adjective; one active erfahren, the verb), hundert (numeral; two active
 * words with that lemma) and oh weh (no active word with that lemma).
 */
const erfahrenAdjective: WordIdentity = { headword: 'erfahren', id: 101, lemma: 'erfahren', slug: 'erfahren-adjektiv', wordType: 'adjective' }
const erfahrenVerb: WordIdentity = { headword: 'erfahren', id: 102, lemma: 'erfahren', slug: 'erfahren', wordType: 'verb' }
const hundertNumeral: WordIdentity = { headword: 'hundert', id: 201, lemma: 'hundert', slug: 'hundert', wordType: 'numeral' }
const hundertNoun: WordIdentity = { headword: 'das Hundert', id: 202, lemma: 'hundert', slug: 'das-hundert', wordType: 'noun' }
const hundertAdjective: WordIdentity = { headword: 'hundert', id: 203, lemma: 'hundert', slug: 'hundert-adjektiv', wordType: 'adjective' }
const ohWeh: WordIdentity = { headword: 'oh weh', id: 301, lemma: 'oh weh', slug: 'oh-weh', wordType: 'interjection' }
const dannAdverb: WordIdentity = { headword: 'dann', id: 401, lemma: 'dann', slug: 'dann', wordType: 'adverb' }

const plainFacts = (wordId: number, wordType: string): CardFacts => ({
  gender: null,
  irregular: false,
  partizip2: null,
  plural: null,
  pluralOnly: false,
  praeteritum: null,
  singularOnly: false,
  verbType: null,
  wordId,
  wordType,
})

const defaultWords = [
  { ...erfahrenAdjective, active: false },
  { ...erfahrenVerb, active: true },
  { ...hundertNumeral, active: false },
  { ...hundertNoun, active: true },
  { ...hundertAdjective, active: true },
  { ...ohWeh, active: false },
  { ...dannAdverb, active: true },
]

/** Review cards whose bulk making fails while `failing` is set. */
class FlakyReviewCards extends InMemoryReviewCards {
  failing = false
  /** Runs once, just before the next answer is recorded: a move landing between the engine's check and the write. */
  beforeRecording: (() => Promise<void>) | null = null

  override async recordAnswer(...args: Parameters<InMemoryReviewCards['recordAnswer']>) {
    const interleaved = this.beforeRecording
    this.beforeRecording = null
    if (interleaved) await interleaved()
    return super.recordAnswer(...args)
  }

  override async addMany(...args: Parameters<InMemoryReviewCards['addMany']>): Promise<number> {
    if (this.failing) throw new Error('database gone')
    return super.addMany(...args)
  }
}

function retiredSetup(lookup: (WordIdentity & { active: boolean })[] = defaultWords) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new FlakyReviewCards()
  const words = new InMemoryWordLookup(lookup)
  const facts = new InMemoryCardFacts([
    plainFacts(101, 'adjective'),
    { ...plainFacts(102, 'verb'), irregular: true, partizip2: 'erfahren', praeteritum: 'erfuhr', verbType: 'strong' },
    { ...plainFacts(201, 'numeral') },
    { ...plainFacts(202, 'noun'), gender: 'das', plural: 'Hunderte' },
    plainFacts(401, 'adverb'),
  ])
  const scheduler = new FakeScheduler()
  const retired = new RetiredWords({
    cards,
    facts,
    retired: new InMemoryRetiredWords(vocabulary, cards),
    scheduler,
    words,
  })
  // The content index holds the active words only, as the import leaves it.
  const review = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([
      { batch: 1, id: 102, rank: 1 },
      { batch: 1, id: 202, rank: 2 },
      { batch: 1, id: 203, rank: 3 },
      { batch: 1, id: 401, rank: 4 },
    ]),
    facts,
    scheduler,
    vocabulary,
  })
  return { cards, retired, review, scheduler, vocabulary }
}

/** Gives the learner cards for a word (as review did before the word retired) and answers the first one Good. */
async function reviewed(
  { cards, scheduler }: { cards: InMemoryReviewCards; scheduler: FakeScheduler },
  learnerId: number,
  wordId: number,
  types: ('gender-and-plural' | 'meaning' | 'principal-parts')[] = ['meaning'],
) {
  await cards.addMany(
    learnerId,
    types.map((cardType) => ({ cardType, createdAt: NOW, scheduling: scheduler.initialState(NOW), wordId })),
  )
  const [first] = (await cards.findDue(learnerId, NOW)).filter((card) => card.wordId === wordId)
  await cards.recordAnswer(learnerId, {
    after: scheduler.next(first.scheduling, 'good', NOW),
    before: first.scheduling,
    cardId: first.id,
    rating: 'good',
    reviewedAt: NOW,
    wordId,
  })
}

const LATER = new Date('2026-12-30T09:00:00.000Z')

/** The learner without the batch path: a session brings only the cards they have. */
const withoutBatchPath: Learner = { ...learner, options: { ...learner.options, batchPath: false } }

describe("a learner's retired words", () => {
  test('lists each retired word with its successor: the one active word with the same lemma and another part of speech', async () => {
    const { retired, vocabulary } = retiredSetup()
    await vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await vocabulary.add(LEARNER_ID, entry(201, { retired: true }))
    await vocabulary.add(LEARNER_ID, entry(301, { retired: true }))
    await vocabulary.add(LEARNER_ID, entry(401))

    expect(await retired.list(LEARNER_ID)).toEqual([
      // Two active words with that lemma: no successor can be told.
      { successor: null, word: hundertNumeral },
      { successor: erfahrenVerb, word: erfahrenAdjective },
      // No active word with that lemma.
      { successor: null, word: ohWeh },
    ].sort((a, b) => a.word.headword.localeCompare(b.word.headword, 'de')))
  })

  test('is empty without retired words, and never lists another learner\'s', async () => {
    const { retired, vocabulary } = retiredSetup()
    await vocabulary.add(LEARNER_ID, entry(401))
    await vocabulary.add(8, entry(101, { retired: true }))

    expect(await retired.list(LEARNER_ID)).toEqual([])
  })
})

describe('removing a retired word', () => {
  test('takes it out of the vocabulary; its cards stay but never come up, and the review log stays whole', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await reviewed(setup, LEARNER_ID, 101)
    const log = setup.cards.logOf(LEARNER_ID)

    expect(await setup.retired.remove(LEARNER_ID, 101)).toBe('removed')

    expect(await setup.vocabulary.findEntry(LEARNER_ID, 101)).toBeNull()
    expect(await setup.retired.list(LEARNER_ID)).toEqual([])
    expect(setup.cards.logOf(LEARNER_ID)).toEqual(log)
    // The answered card still exists for the log to point at.
    expect(await setup.cards.findCard(LEARNER_ID, log[0].cardId)).toMatchObject({ wordId: 101 })
    expect((await setup.review.preview(learner, LATER)).dueCards).toBe(0)
    expect((await setup.review.start(learner, LATER)).cards.filter((card) => card.wordId === 101)).toEqual([])
  })

  test('its cards stop counting: introduced today, it gives its slot back even if the word comes back', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(401, { retired: true }))
    await reviewed(setup, LEARNER_ID, 401)
    await setup.retired.remove(LEARNER_ID, 401)

    // Word 401 is active again (back in a later import); one new word a day.
    const state = await new LearningEngine({
      content: new InMemoryContentIndex([
        { batch: 1, id: 401, rank: 1 },
        { batch: 1, id: 402, rank: 2 },
      ]),
      reviews: setup.cards,
      vocabulary: setup.vocabulary,
    }).load({ ...learner, dailyNewWordLimit: 1 })

    expect(state.todaysNewWords(NOW).map(({ word }) => word.id)).toEqual([402])
  })

  test('twice (a double submit) removes it once', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))

    expect(await setup.retired.remove(LEARNER_ID, 101)).toBe('removed')
    expect(await setup.retired.remove(LEARNER_ID, 101)).toBe('not-retired')
  })

  test('refuses a word that is not retired, and never touches another learner', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(401))
    await setup.vocabulary.add(8, entry(101, { retired: true }))

    expect(await setup.retired.remove(LEARNER_ID, 401)).toBe('not-retired')
    expect(await setup.retired.remove(LEARNER_ID, 101)).toBe('not-retired')

    expect(await setup.vocabulary.findEntry(LEARNER_ID, 401)).not.toBeNull()
    expect(await setup.vocabulary.findEntry(8, 101)).toMatchObject({ retired: true })
  })
})

describe('moving a retired word to its successor', () => {
  test("moves its cards to the successor, which enters the vocabulary as the retired word was; the review log stays", async () => {
    const setup = retiredSetup()
    const added = new Date('2026-11-01T08:00:00.000Z')
    await setup.vocabulary.add(LEARNER_ID, entry(101, { addedAt: added, addedHow: 'added-from-page', retired: true }))
    await reviewed(setup, LEARNER_ID, 101)
    const [card] = await setup.cards.findDue(LEARNER_ID, LATER)
    const log = setup.cards.logOf(LEARNER_ID)

    expect(await setup.retired.move(LEARNER_ID, 101, LATER)).toEqual({ status: 'moved', successor: erfahrenVerb })

    expect(await setup.vocabulary.findEntry(LEARNER_ID, 101)).toBeNull()
    expect(await setup.vocabulary.findEntry(LEARNER_ID, 102)).toEqual({
      addedAt: added,
      addedHow: 'added-from-page',
      known: false,
      retired: false,
      wordId: 102,
    })
    // The answered card moved with its FSRS state; the verb's principal-parts card is made new.
    expect(await setup.cards.findCard(LEARNER_ID, card.id)).toEqual({ ...card, wordId: 102 })
    const due = await setup.cards.findDue(LEARNER_ID, LATER)
    expect(due.map(({ cardType, wordId }) => ({ cardType, wordId }))).toEqual([
      { cardType: 'meaning', wordId: 102 },
      { cardType: 'principal-parts', wordId: 102 },
    ])
    // The log is untouched: it still says the answer was for the retired word.
    expect(setup.cards.logOf(LEARNER_ID)).toEqual(log)
    expect(log[0]).toMatchObject({ cardId: card.id, wordId: 101 })
    expect(await setup.retired.list(LEARNER_ID)).toEqual([])
    expect((await setup.review.start(withoutBatchPath, LATER)).cards.map((due) => due.wordId)).toEqual([102, 102])
  })

  test("a card type the successor can't have stays with the retired word, which leaves the vocabulary", async () => {
    // das Hundert (a noun) retired; hundert, the numeral, is the one active word with that lemma.
    const setup = retiredSetup([
      { ...hundertNumeral, active: true },
      { ...hundertNoun, active: false },
    ])
    await setup.vocabulary.add(LEARNER_ID, entry(202, { retired: true }))
    await reviewed(setup, LEARNER_ID, 202, ['meaning', 'gender-and-plural'])
    const log = setup.cards.logOf(LEARNER_ID)

    expect(await setup.retired.move(LEARNER_ID, 202, LATER)).toEqual({ status: 'moved', successor: hundertNumeral })

    const cards = [await setup.cards.findCard(LEARNER_ID, 1), await setup.cards.findCard(LEARNER_ID, 2)]
    expect(cards.map((card) => ({ cardType: card?.cardType, wordId: card?.wordId }))).toEqual([
      { cardType: 'meaning', wordId: 201 },
      { cardType: 'gender-and-plural', wordId: 202 },
    ])
    expect(await setup.vocabulary.findEntry(LEARNER_ID, 202)).toBeNull()
    expect(setup.cards.logOf(LEARNER_ID)).toEqual(log)
    expect((await setup.review.start(withoutBatchPath, LATER)).cards.map((due) => due.wordId)).toEqual([])
  })

  test("a successor already in the vocabulary keeps its entry and its own card of the same type", async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await reviewed(setup, LEARNER_ID, 101)
    await setup.vocabulary.add(LEARNER_ID, entry(102, { addedHow: 'added-from-page' }))
    await setup.cards.addMany(LEARNER_ID, [
      { cardType: 'meaning', createdAt: NOW, scheduling: setup.scheduler.initialState(NOW), wordId: 102 },
    ])
    const successorCard = await setup.cards.findCard(LEARNER_ID, 2)

    expect((await setup.retired.move(LEARNER_ID, 101, LATER)).status).toBe('moved')

    expect(await setup.cards.findCard(LEARNER_ID, 2)).toEqual(successorCard)
    // The moved word's own meaning card stays with it, out of review.
    expect(await setup.cards.findCard(LEARNER_ID, 1)).toMatchObject({ cardType: 'meaning', wordId: 101 })
    expect(await setup.vocabulary.findEntry(LEARNER_ID, 102)).toMatchObject({ addedHow: 'added-from-page', addedAt: NOW })
    expect(await setup.vocabulary.findEntry(LEARNER_ID, 101)).toBeNull()
  })

  test('twice (a double submit) moves once', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await reviewed(setup, LEARNER_ID, 101)

    await setup.retired.move(LEARNER_ID, 101, LATER)
    const after = await setup.cards.findDue(LEARNER_ID, LATER)

    expect(await setup.retired.move(LEARNER_ID, 101, LATER)).toEqual({ status: 'not-retired' })
    expect(await setup.cards.findDue(LEARNER_ID, LATER)).toEqual(after)
  })

  test('is refused without a successor, for a word that is not retired, and for another learner', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(201, { retired: true }))
    await setup.vocabulary.add(LEARNER_ID, entry(401))
    await setup.vocabulary.add(8, entry(101, { retired: true }))

    expect(await setup.retired.move(LEARNER_ID, 201, LATER)).toEqual({ status: 'no-successor' })
    expect(await setup.retired.move(LEARNER_ID, 401, LATER)).toEqual({ status: 'not-retired' })
    expect(await setup.retired.move(LEARNER_ID, 101, LATER)).toEqual({ status: 'not-retired' })

    expect(await setup.vocabulary.findEntry(LEARNER_ID, 201)).toMatchObject({ retired: true })
    expect(await setup.vocabulary.findEntry(8, 101)).toMatchObject({ retired: true })
    expect(await setup.vocabulary.findEntry(8, 102)).toBeNull()
  })
})

describe('answering after a word retired (fix round 1)', () => {
  test('an answer from a session opened before a move is refused: it is never logged for the successor', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await reviewed(setup, LEARNER_ID, 101)
    const [shown] = await setup.cards.findDue(LEARNER_ID, LATER)
    const log = setup.cards.logOf(LEARNER_ID)
    await setup.retired.move(LEARNER_ID, 101, LATER)

    const outcome = await setup.review.answer(
      learner,
      { cardId: shown.id, rating: 'good', reps: shown.scheduling.reps, wordId: 101 },
      LATER,
    )

    expect(outcome).toEqual({ status: 'not-found' })
    expect(setup.cards.logOf(LEARNER_ID)).toEqual(log)
    expect((await setup.cards.findCard(LEARNER_ID, shown.id))?.scheduling).toEqual(shown.scheduling)
  })

  test('a card of a retired or removed word is not answered', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(401, { retired: true }))
    await reviewed(setup, LEARNER_ID, 401)
    const [card] = await setup.cards.findDue(LEARNER_ID, LATER)
    const answer = { cardId: card.id, rating: 'good' as const, reps: card.scheduling.reps, wordId: 401 }

    expect(await setup.review.answer(learner, answer, LATER)).toEqual({ status: 'not-found' })
    await setup.retired.remove(LEARNER_ID, 401)
    expect(await setup.review.answer(learner, answer, LATER)).toEqual({ status: 'not-found' })
    expect(setup.cards.logOf(LEARNER_ID)).toHaveLength(1)
  })
})

describe('complete card sets (fix round 1)', () => {
  test('a word that comes back after a move gets its full card set when it comes up again', async () => {
    // das Hundert (noun) retired and moved to hundert (numeral): its gender-and-plural card stayed behind.
    const setup = retiredSetup([
      { ...hundertNumeral, active: true },
      { ...hundertNoun, active: false },
    ])
    await setup.vocabulary.add(LEARNER_ID, entry(202, { retired: true }))
    await reviewed(setup, LEARNER_ID, 202, ['meaning', 'gender-and-plural'])
    await setup.retired.move(LEARNER_ID, 202, LATER)

    // A later import brings das Hundert back, and the learner adds it again from its page.
    await new LearningEngine({
      content: new InMemoryContentIndex([{ batch: 1, id: 202, rank: 2 }]),
      reviews: setup.cards,
      vocabulary: setup.vocabulary,
    }).addWord(LEARNER_ID, 202, { known: false }, LATER)
    const session = await setup.review.start(withoutBatchPath, LATER)

    expect(
      session.cards.filter((card) => card.wordId === 202).map((card) => card.cardType).sort(),
    ).toEqual(['gender-and-plural', 'meaning'])
  })

  test("a successor whose missing card could not be made at the move gets it at its next session", async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(101, { retired: true }))
    await reviewed(setup, LEARNER_ID, 101)
    setup.cards.failing = true

    // The move itself happened; only the verb's principal-parts card is missing.
    expect(await setup.retired.move(LEARNER_ID, 101, LATER)).toEqual({ status: 'moved', successor: erfahrenVerb })
    setup.cards.failing = false
    const session = await setup.review.start(withoutBatchPath, LATER)

    expect(session.cards.map(({ cardType, wordId }) => ({ cardType, wordId }))).toEqual([
      { cardType: 'meaning', wordId: 102 },
      { cardType: 'principal-parts', wordId: 102 },
    ])
  })
})

describe('a move landing while an answer is recorded (fix round 2)', () => {
  test('the answer is not logged for the successor, and the moved card keeps its state', async () => {
    const setup = retiredSetup()
    await setup.vocabulary.add(LEARNER_ID, entry(401))
    await reviewed(setup, LEARNER_ID, 401)
    const [shown] = await setup.cards.findDue(LEARNER_ID, LATER)
    const log = setup.cards.logOf(LEARNER_ID)
    // After the engine has checked the card, its word is moved to word 402.
    setup.cards.beforeRecording = async () => setup.cards.repoint(LEARNER_ID, 401, 402, ['meaning'])

    const outcome = await setup.review.answer(
      learner,
      { cardId: shown.id, rating: 'good', reps: shown.scheduling.reps, wordId: 401 },
      LATER,
    )

    expect(outcome.status).not.toBe('answered')
    expect(setup.cards.logOf(LEARNER_ID)).toEqual(log)
    expect(await setup.cards.findCard(LEARNER_ID, shown.id)).toEqual({ ...shown, wordId: 402 })
  })
})
