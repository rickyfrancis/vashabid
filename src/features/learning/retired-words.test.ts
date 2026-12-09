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

    expect(state.progressOf(1)).toEqual({ batch: 1, inVocabulary: 9, total: 10 })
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

function retiredSetup() {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const words = new InMemoryWordLookup([
    { ...erfahrenAdjective, active: false },
    { ...erfahrenVerb, active: true },
    { ...hundertNumeral, active: false },
    { ...hundertNoun, active: true },
    { ...hundertAdjective, active: true },
    { ...ohWeh, active: false },
    { ...dannAdverb, active: true },
  ])
  const retired = new RetiredWords({
    cards,
    facts: new InMemoryCardFacts([
      plainFacts(101, 'adjective'),
      { ...plainFacts(102, 'verb'), irregular: true, partizip2: 'erfahren', praeteritum: 'erfuhr', verbType: 'strong' },
      plainFacts(401, 'adverb'),
    ]),
    retired: new InMemoryRetiredWords(vocabulary, cards),
    scheduler: new FakeScheduler(),
    words,
  })
  return { cards, retired, vocabulary }
}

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
