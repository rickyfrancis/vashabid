import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from '@/features/learning/engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from '@/features/learning/in-memory'
import type { IndexWord, LearnerContext, WordReviewState } from '@/features/learning/types'
import { InMemoryPlacementWords } from '@/features/placement-test/in-memory'
import type { PlacementWord } from '@/features/placement-test/placement-question'
import { InMemoryExamWords } from './in-memory'
import { ExamWordsService, QUICK_CHECK_GROUP } from './service'
import type { ListWord } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER_ID = 7

/** Words 1–60 in rank order; the list holds every second one from word 2 on, so the path is 2, 4, 6, … */
const words: IndexWord[] = Array.from({ length: 60 }, (_, index) => ({ batch: Math.floor(index / 100) + 1, id: index + 1, rank: index + 1 }))
const english = (id: number) => `meaning ${id}`
const listWords: ListWord[] = [
  { topics: ['wohnen'], wordId: 6 },
  { topics: ['wohnen', 'banken'], wordId: 2 },
  { topics: ['banken'], wordId: 4 },
  { topics: [], wordId: 8 },
  ...Array.from({ length: 22 }, (_, index) => ({ topics: ['arbeit' as const], wordId: 10 + 2 * index })),
]
const placementWords: PlacementWord[] = words.map(({ id, rank }) => ({
  batch: 1,
  headword: `Wort${id}`,
  id: Number(id),
  meanings: [english(Number(id))],
  rank: rank!,
  wordType: 'verb',
}))

function setup({ hide = false, list = listWords, reviews = [] as WordReviewState[] } = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  const content = words.map((word) => (word.id === 4 ? { ...word, usageLabels: ['vulgar'] } : word))
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(content),
    reviews: new InMemoryReviewStates({ [LEARNER_ID]: reviews }),
    vocabulary,
  })
  const learner: LearnerContext = {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options, hideVulgarAndOffensiveWords: hide },
  }
  const service = new ExamWordsService({
    list: new InMemoryExamWords(list, (id) => ({ bangla: id === 2 ? 'অর্থ' : null, english: english(id), headword: `Wort${id}`, id, slug: `wort-${id}` })),
    placement: new InMemoryPlacementWords(placementWords),
    random: () => 0,
  })
  return { engine, load: () => engine.load(learner), service, vocabulary }
}

describe('the Words page of the exam area', () => {
  test('lists the exam topics with how much is learnt and how many are known words; entries without a topic under other topics', async () => {
    const { engine, load, service } = setup({ reviews: [{ introducedAt: NOW, stabilityDays: 30, wordId: 6 }] })
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)
    await engine.addWord(LEARNER_ID, 6, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 10, { known: false }, NOW)

    const overview = await service.overview(await load())

    expect(overview).toEqual({
      known: 1,
      learnt: 2,
      topics: [
        { known: 0, learnt: 0, topic: 'arbeit', total: 22 },
        { known: 1, learnt: 1, topic: 'banken', total: 2 },
        { known: 1, learnt: 2, topic: 'wohnen', total: 2 },
        { known: 0, learnt: 0, topic: 'other', total: 1 },
      ],
      total: 26,
    })
  })

  test('leaves hidden words out when the learner hides them', async () => {
    const { load, service } = setup({ hide: true })
    expect((await service.overview(await load()))?.topics.find(({ topic }) => topic === 'banken')).toEqual({
      known: 0,
      learnt: 0,
      topic: 'banken',
      total: 1,
    })
  })

  test('a topic lists its words, most frequent first, with their meaning and learning stage', async () => {
    const { engine, load, service } = setup({ reviews: [{ introducedAt: NOW, stabilityDays: 30, wordId: 6 }] })
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)
    await engine.addWord(LEARNER_ID, 6, { known: false }, NOW)

    expect(await service.topic(await load(), 'wohnen')).toEqual([
      { bangla: 'অর্থ', english: 'meaning 2', headword: 'Wort2', id: 2, slug: 'wort-2', stage: 'known' },
      { bangla: null, english: 'meaning 6', headword: 'Wort6', id: 6, slug: 'wort-6', stage: 'learnt' },
    ])
    expect((await service.topic(await load(), 'other'))?.map(({ id, stage }) => [id, stage])).toEqual([[8, 'new']])
  })

  test('with no list imported, there is nothing to show', async () => {
    const { load, service } = setup({ list: [] })
    expect(await service.overview(await load())).toBeNull()
    expect(await service.topic(await load(), 'wohnen')).toBeNull()
    expect(await service.group(await load(), { after: -1, from: 'path' })).toBeNull()
  })
})

describe('the quick check', () => {
  test('brings the list words in groups of 20 from the start of the path, leaving out known and learnt words', async () => {
    const { engine, load, service } = setup()
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)

    const first = await service.group(await load(), { after: -1, from: 'path' })
    expect(first?.words.map(({ id }) => id)).toEqual([4, 6, 8, ...Array.from({ length: 17 }, (_, index) => 10 + 2 * index)])
    expect(first?.words[0]).toEqual({ headword: 'Wort4', id: 4 })

    const second = await service.group(await load(), { after: first!.next!, from: 'path' })
    expect(second).toEqual({ next: null, words: [44, 46, 48, 50, 52].map((id) => ({ headword: `Wort${id}`, id })) })
  })

  test('brings the words of one topic', async () => {
    const { load, service } = setup()
    expect((await service.group(await load(), { after: -1, from: 'banken' }))?.words.map(({ id }) => id)).toEqual([2, 4])
    expect((await service.group(await load(), { after: -1, from: 'other' }))?.words.map(({ id }) => id)).toEqual([8])
  })

  test(`asks two of the ticked words with three options, the right one among them`, async () => {
    const { service } = setup()
    const questions = await service.questions([2, 6, 8])

    expect(questions).toHaveLength(2)
    for (const question of questions) {
      expect(question.options).toHaveLength(3)
      expect(question.options).toContain(english(question.wordId))
      expect([2, 6, 8]).toContain(question.wordId)
    }
    expect(await service.questions([6])).toHaveLength(1)
    expect(await service.questions([])).toEqual([])
    // Only list words.
    expect(await service.questions([3])).toEqual([])
  })

  test('marks the ticked words as known through the learning engine; a wrong answer takes its tick back', async () => {
    const { engine, load, service } = setup()
    await engine.addWord(LEARNER_ID, 8, { known: false }, NOW)

    const outcome = await service.finish(engine, LEARNER_ID, {
      answers: [
        { choice: english(2), wordId: 2 },
        { choice: english(10), wordId: 6 },
      ],
      ticked: [2, 6, 8],
    }, NOW)

    expect(outcome).toEqual({ known: 2, takenBack: [{ headword: 'Wort6', id: 6 }] })
    const state = await load()
    expect(state.entryOf(2)).toMatchObject({ addedHow: 'added-from-page', known: true })
    expect(state.entryOf(8)).toMatchObject({ known: true })
    expect(state.entryOf(6)).toBeNull()
  })

  test('refuses what the quick check could not have sent', async () => {
    const { engine, service } = setup()
    const finish = (input: unknown) => service.finish(engine, LEARNER_ID, input, NOW)

    expect(await finish({ answers: [], ticked: [3] })).toBe('invalid')
    expect(await finish({ answers: [], ticked: Array.from({ length: QUICK_CHECK_GROUP + 1 }, (_, index) => 10 + 2 * index) })).toBe('invalid')
    expect(await finish({ answers: [{ choice: 'x', wordId: 6 }], ticked: [2] })).toBe('invalid')
    expect(await finish({ answers: [], ticked: [2, 2] })).toBe('invalid')
    expect(await finish('nothing')).toBe('invalid')
  })
})
