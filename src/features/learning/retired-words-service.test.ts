import { describe, expect, test } from 'vitest'

import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import { RetiredWords } from './retired-words'
import { InMemoryRetiredWords, InMemoryWordLookup } from './retired-words-in-memory'
import { RetiredWordsService } from './retired-words-service'
import type { VocabularyEntry } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER = { id: 7 }

const retiredEntry = (wordId: number): VocabularyEntry => ({
  addedAt: NOW,
  addedHow: 'batch-path',
  known: false,
  retired: true,
  wordId,
})

async function setup() {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  await vocabulary.add(LEARNER.id, retiredEntry(101))
  await vocabulary.add(LEARNER.id, retiredEntry(301))
  const service = new RetiredWordsService(
    new RetiredWords({
      cards,
      facts: new InMemoryCardFacts([]),
      retired: new InMemoryRetiredWords(vocabulary, cards),
      scheduler: new FakeScheduler(),
      words: new InMemoryWordLookup([
        { active: false, headword: 'erfahren', id: 101, lemma: 'erfahren', slug: 'erfahren-adj', wordType: 'adjective' },
        { active: true, headword: 'erfahren', id: 102, lemma: 'erfahren', slug: 'erfahren', wordType: 'verb' },
        { active: false, headword: 'oh weh', id: 301, lemma: 'oh weh', slug: 'oh-weh', wordType: 'interjection' },
      ]),
    }),
    () => NOW,
  )
  return { service, vocabulary }
}

describe('RetiredWordsService', () => {
  test('shows each retired word with the successor it can move to', async () => {
    const { service } = await setup()

    expect(await service.list(LEARNER)).toEqual([
      { headword: 'erfahren', successor: { headword: 'erfahren', slug: 'erfahren' }, wordId: 101 },
      { headword: 'oh weh', successor: null, wordId: 301 },
    ])
  })

  test('removes and moves; a second submit is reported as already done', async () => {
    const { service, vocabulary } = await setup()

    expect(await service.remove(LEARNER, { wordId: 301 })).toEqual({ status: 'removed' })
    expect(await service.remove(LEARNER, { wordId: 301 })).toEqual({ status: 'already-done' })
    expect(await service.move(LEARNER, { wordId: 101 })).toEqual({ status: 'moved' })
    expect(await service.move(LEARNER, { wordId: 101 })).toEqual({ status: 'already-done' })

    expect(await vocabulary.findByLearner(LEARNER.id)).toEqual([
      { ...retiredEntry(102), retired: false },
    ])
  })

  test('a word without a successor cannot be moved; bad input is refused', async () => {
    const { service } = await setup()

    expect(await service.move(LEARNER, { wordId: 301 })).toEqual({ status: 'no-successor' })
    expect(await service.remove(LEARNER, { wordId: 'x' })).toEqual({ status: 'error' })
    expect(await service.move(LEARNER, {})).toEqual({ status: 'error' })
  })
})
