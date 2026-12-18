import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine, type LearnerState } from '@/features/learning/engine'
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
/** Word 52 is on the list but can't be asked: it has no placement question. */
const placementWords: PlacementWord[] = words.filter(({ id }) => id !== 52).map(({ id, rank }) => ({
  batch: 1,
  headword: `Wort${id}`,
  id: Number(id),
  meanings: [english(Number(id))],
  rank: rank!,
  wordType: 'verb',
}))

const SECRET = 'a secret of the tests'

function setup({
  bangla = (id: number): null | string => (id === 2 ? 'অর্থ' : null),
  hide = false,
  list = listWords,
  reviews = [] as WordReviewState[],
} = {}) {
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
    list: new InMemoryExamWords(list, (id) => ({ bangla: bangla(id), english: english(id), headword: `Wort${id}`, id, slug: `wort-${id}` })),
    placement: new InMemoryPlacementWords(placementWords),
    secret: SECRET,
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
    expect(await service.group(await load(), { after: null, from: 'path' })).toBeNull()
  })
})

describe('the quick check', () => {
  test('brings the list words in groups of 20 from the start of the path, leaving out known and learnt words', async () => {
    const { engine, load, service } = setup()
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)

    const first = await service.group(await load(), { after: null, from: 'path' })
    expect(first?.words.map(({ id }) => id)).toEqual([4, 6, 8, ...Array.from({ length: 17 }, (_, index) => 10 + 2 * index)])
    expect(first?.words[0]).toEqual({ headword: 'Wort4', id: 4 })
    expect(first?.next).toEqual({ id: 42, rank: 42 })

    const second = await service.group(await load(), { after: first!.next, from: 'path' })
    expect(second).toEqual({ next: null, words: [44, 46, 48, 50, 52].map((id) => ({ headword: `Wort${id}`, id })) })
  })

  test('goes on after the last word shown, whatever changed in between: nothing is skipped or shown again', async () => {
    const list = [...listWords]
    const { load, service } = setup({ list })
    const first = await service.group(await load(), { after: null, from: 'path' })
    expect(first?.words.at(-1)?.id).toBe(40)

    // Between the groups two entries of the first group leave the list, and a more frequent word joins it.
    for (const gone of [4, 6]) list.splice(list.findIndex(({ wordId }) => wordId === gone), 1)
    list.push({ topics: [], wordId: 1 })

    const second = await service.group(await load(), { after: first!.next, from: 'path' })
    expect(second?.words.map(({ id }) => id)).toEqual([42, 44, 46, 48, 50, 52])
  })

  test('brings the words of one topic', async () => {
    const { load, service } = setup()
    expect((await service.group(await load(), { after: null, from: 'banken' }))?.words.map(({ id }) => id)).toEqual([2, 4])
    expect((await service.group(await load(), { after: null, from: 'other' }))?.words.map(({ id }) => id)).toEqual([8])
  })

  const EN = { language: 'en', now: NOW } as const

  test('asks two of the ticked words with three options, the right one among them, and asked again the same', async () => {
    const { load, service } = setup()
    const asked = await service.questions(await load(), LEARNER_ID, [2, 6, 8], EN)
    if (asked === 'invalid') throw new Error('refused')

    expect(asked.questions).toHaveLength(2)
    for (const question of asked.questions) {
      expect(question.options).toHaveLength(3)
      expect(question.options).toContain(english(question.wordId))
      expect(question.language).toBe('en')
      expect([2, 6, 8]).toContain(question.wordId)
    }
    // Asking again rolls nothing new: the same ticks bring the same questions.
    expect(await service.questions(await load(), LEARNER_ID, [8, 2, 6], EN)).toMatchObject({ questions: asked.questions })
    expect(await service.questions(await load(), LEARNER_ID, [6], EN)).toMatchObject({ questions: [{ wordId: 6 }] })
    expect(await service.questions(await load(), LEARNER_ID, [], EN)).toMatchObject({ questions: [] })
  })

  test('refuses ticks no group could have held', async () => {
    const { engine, load, service } = setup()
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)
    const ask = async (ticked: unknown) => service.questions(await load(), LEARNER_ID, ticked, EN)

    expect(await ask([3])).toBe('invalid')
    expect(await ask(Array.from({ length: QUICK_CHECK_GROUP + 1 }, (_, index) => 10 + 2 * index))).toBe('invalid')
    expect(await ask([6, 6])).toBe('invalid')
    expect(await ask('nothing')).toBe('invalid')
    // A known word is in no group.
    expect(await ask([2, 6])).toBe('invalid')
  })

  /** The questions for these ticks, and the answers: the right meaning, or for the words in `wrong` another one. */
  async function asked(service: ExamWordsService, load: () => Promise<LearnerState>, ticked: number[], wrong: number[] = []) {
    const result = await service.questions(await load(), LEARNER_ID, ticked, EN)
    if (result === 'invalid') throw new Error('refused')
    const answers = result.questions.map(({ options, wordId }) => ({
      choice: wrong.includes(wordId) ? options.find((option) => option !== english(wordId))! : english(wordId),
      wordId,
    }))
    return { answers, questions: result.questions, ticked, token: result.token }
  }

  test('marks the ticked words as known through the learning engine; a wrong answer takes its tick back', async () => {
    const { engine, load, service } = setup()
    await engine.addWord(LEARNER_ID, 8, { known: false }, NOW)
    const check = await asked(service, load, [2, 6, 8])
    const [right, wrong] = check.questions.map(({ wordId }) => wordId)

    const outcome = await service.finish(engine, LEARNER_ID, { ...check, answers: (await asked(service, load, [2, 6, 8], [wrong])).answers }, NOW)

    expect(outcome).toEqual({ known: 2, takenBack: [{ headword: `Wort${wrong}`, id: wrong }] })
    const state = await load()
    expect(state.entryOf(right)).toMatchObject({ addedHow: 'added-from-page', known: true })
    expect(state.entryOf(8)).toMatchObject({ known: true })
    expect(state.entryOf(wrong)).toBeNull()
  })

  test('without the answers to its own questions, a group changes nothing', async () => {
    const { engine, load, service, vocabulary } = setup()
    const check = await asked(service, load, [2, 6, 8])
    const finish = (input: object, now = NOW) => service.finish(engine, LEARNER_ID, { ...check, ...input }, now)
    const [first, second] = check.answers
    const unasked = [2, 6, 8].find((id) => !check.questions.some(({ wordId }) => wordId === id))!

    expect(await finish({ answers: [] })).toBe('invalid')
    expect(await finish({ answers: [first] })).toBe('invalid')
    expect(await finish({ answers: [first, { choice: english(unasked), wordId: unasked }] })).toBe('invalid')
    expect(await finish({ answers: [first, second, { choice: english(unasked), wordId: unasked }] })).toBe('invalid')
    expect(await finish({ ticked: [2, 6, 8, 10] })).toBe('invalid')
    expect(await finish({ ticked: [2, 6] })).toBe('invalid')
    expect(await finish({ token: undefined })).toBe('invalid')
    // The signed text starts with `eyJ` (`{"`): another first letter is another claim.
    expect(await finish({ token: `f${check.token.slice(1)}` })).toBe('invalid')
    expect(await finish({}, new Date(NOW.getTime() + 61 * 60_000))).toBe('invalid')
    expect(await service.finish(engine, LEARNER_ID + 1, check, NOW)).toBe('invalid')
    expect(await service.finish(engine, LEARNER_ID, 'nothing', NOW)).toBe('invalid')
    expect(await vocabulary.findByLearner(LEARNER_ID)).toEqual([])
    expect(await vocabulary.findByLearner(LEARNER_ID + 1)).toEqual([])

    // Within the hour, the same answers are taken, in any order.
    expect(await finish({ answers: [second, first], ticked: [8, 6, 2] }, new Date(NOW.getTime() + 59 * 60_000))).toEqual({ known: 3, takenBack: [] })
  })

  test('in Bangla the options are Bangla where every option has a reviewed Bangla meaning, otherwise all English', async () => {
    const BN = { language: 'bn', now: NOW } as const
    const everyOption = setup({ bangla: (id) => `অর্থ ${id}` })
    const inBangla = await everyOption.service.questions(await everyOption.load(), LEARNER_ID, [6], BN)
    if (inBangla === 'invalid') throw new Error('refused')
    const [question] = inBangla.questions
    expect(question.language).toBe('bn')
    expect(question.options).toContain('অর্থ 6')
    for (const option of question.options) expect(option).toMatch(/^অর্থ \d+$/)
    // The Bangla meaning is the right answer then.
    const right = { answers: [{ choice: 'অর্থ 6', wordId: 6 }], ticked: [6], token: inBangla.token }
    expect(await everyOption.service.finish(everyOption.engine, LEARNER_ID, right, NOW)).toEqual({ known: 1, takenBack: [] })
    // In English, English.
    expect(await everyOption.service.questions(await everyOption.load(), LEARNER_ID, [8], EN)).toMatchObject({
      questions: [{ language: 'en', options: expect.arrayContaining([english(8)]) }],
    })

    // A lone English option would give the answer away: never mixed.
    const onlyTheWord = setup({ bangla: (id) => (id === 6 ? 'অর্থ 6' : null) })
    const mixed = await onlyTheWord.service.questions(await onlyTheWord.load(), LEARNER_ID, [6], BN)
    if (mixed === 'invalid') throw new Error('refused')
    expect(mixed.questions[0].language).toBe('en')
    expect(mixed.questions[0].options).toContain(english(6))
    expect(mixed.questions[0].options).not.toContain('অর্থ 6')
  })

  test('a group with no word to ask needs no answer', async () => {
    const { engine, load, service } = setup()
    const nothingToAsk = await asked(service, load, [52])
    expect(nothingToAsk.questions).toEqual([])
    expect(await service.finish(engine, LEARNER_ID, nothingToAsk, NOW)).toEqual({ known: 1, takenBack: [] })

    const nothingTicked = await asked(service, load, [])
    expect(await service.finish(engine, LEARNER_ID, nothingTicked, NOW)).toEqual({ known: 0, takenBack: [] })
  })
})
