import { describe, expect, test, vi } from 'vitest'

import { InMemoryPlacementWords } from './in-memory'
import type { PlacementWord } from './placement-question'
import { PlacementTestService } from './service'
import type { GivenAnswer } from './types'

const types = ['noun', 'verb', 'adjective'] as const

/** Words of three parts of speech, each with a meaning of its own. */
function wordList(batches: number, perBatch = 12): PlacementWord[] {
  return Array.from({ length: batches * perBatch }, (_, index) => ({
    batch: Math.floor(index / perBatch) + 1,
    headword: `Wort${index + 1}`,
    id: index + 1,
    meanings: [`meaning${index + 1}`, `other${index + 1}`],
    rank: index + 1,
    wordType: types[index % 3],
  }))
}

/** Takes the whole test; answers are checked by the service, from the options it showed. */
async function takeTest(words: PlacementWord[], knows: (word: PlacementWord) => boolean) {
  const service = new PlacementTestService(new InMemoryPlacementWords(words))
  const answers: GivenAnswer[] = []
  const asked: PlacementWord[] = []
  for (;;) {
    const result = await service.next({ answers })
    if (result.kind !== 'question') return { asked, result }
    expect(result.number).toBe(answers.length + 1)
    const word = words.find(({ id }) => id === result.question.wordId)!
    const right = result.question.options.find((option) => word.meanings.includes(option))!
    asked.push(word)
    answers.push({ choice: knows(word) ? right : null, wordId: word.id })
  }
}

describe('PlacementTestService', () => {
  test('asks at most 30 different words and suggests a batch near what the learner knows', async () => {
    const words = wordList(40)
    for (let known = 0; known <= 40; known++) {
      const { asked, result } = await takeTest(words, (word) => word.batch <= known)

      expect(asked.length).toBeLessThanOrEqual(30)
      expect(new Set(asked).size).toBe(asked.length)
      if (result.kind !== 'suggestion') throw new Error(result.kind)
      expect(result.batch).toBeLessThanOrEqual(known + 1)
      expect(result.batch).toBeGreaterThanOrEqual(known - 2)
      expect(result.wordsBefore).toBe((result.batch - 1) * 12)
    }
  })

  test('two words written alike are not both asked while there are others', async () => {
    const words = wordList(40, 40).map((word) => ({ ...word, headword: `Wort${Math.ceil(word.id / 2)}` }))
    for (let known = 0; known <= 40; known += 4) {
      const { asked } = await takeTest(words, (word) => word.batch <= known)
      expect(new Set(asked.map(({ headword }) => headword)).size).toBe(asked.length)
    }
  })

  test('a question shows the headword and the options, and nothing that tells which one is right', async () => {
    const words = wordList(40)
    const result = await new PlacementTestService(new InMemoryPlacementWords(words)).next({ answers: [] })

    if (result.kind !== 'question') throw new Error(result.kind)
    expect(Object.keys(result.question).sort()).toEqual(['headword', 'options', 'wordId'])
    expect(result.question.options).toHaveLength(4)
  })

  test('wrong options come from words of the same part of speech and similar rank', async () => {
    const words = wordList(40)
    for (let run = 0; run < 20; run++) {
      const result = await new PlacementTestService(new InMemoryPlacementWords(words)).next({ answers: [] })
      if (result.kind !== 'question') throw new Error(result.kind)
      const { options, wordId } = result.question
      const asked = words.find(({ id }) => id === wordId)!
      for (const option of options) {
        const from = words.find(({ meanings }) => meanings.includes(option))!
        expect(from.wordType).toBe(asked.wordType)
        expect(Math.abs(from.rank - asked.rank)).toBeLessThanOrEqual(45)
      }
    }
  })

  test('with too few words of one part of speech they come from other ones', async () => {
    const words = wordList(3).map((word, index) => ({
      ...word,
      wordType: index === 12 ? ('numeral' as const) : word.wordType,
    }))
    // The first random number picks the word: the numeral, the first of batch 2.
    const service = new PlacementTestService(new InMemoryPlacementWords(words), () => 0)
    const result = await service.next({ answers: [] })

    if (result.kind !== 'question') throw new Error(result.kind)
    expect(result.question.wordId).toBe(13)
    expect(result.question.options).toHaveLength(4)
  })

  test('no wrong option shares one of several alternatives with the right one', async () => {
    const pool = ['government/administration', 'state/government', 'door', 'tree or bush', 'river']
    const words = pool.map((meaning, index) => ({
      batch: index === 0 ? 1 : 2,
      headword: `Wort${index + 1}`,
      id: index + 1,
      meanings: [meaning],
      rank: index + 1,
      wordType: 'noun' as const,
    }))
    const service = new PlacementTestService(new InMemoryPlacementWords(words))
    for (let run = 0; run < 20; run++) {
      const result = await service.next({ answers: [] })
      if (result.kind !== 'question') throw new Error(result.kind)
      expect([...result.question.options].sort()).toEqual([
        'door',
        'government/administration',
        'river',
        'tree or bush',
      ])
    }
  })

  test('a list too small for four options ends the test with batch 1', async () => {
    const words = wordList(2).filter(({ id }) => id === 1 || id === 2 || id === 13)
    const result = await new PlacementTestService(new InMemoryPlacementWords(words)).next({ answers: [] })

    expect(result).toEqual({ batch: 1, kind: 'suggestion', wordsBefore: 0 })
  })

  test('stopped early it suggests from the answers so far', async () => {
    const service = new PlacementTestService(new InMemoryPlacementWords(wordList(40)))

    expect(await service.next({ answers: [], stopped: true })).toEqual({
      batch: 1,
      kind: 'suggestion',
      wordsBefore: 0,
    })
  })

  describe('answers from the browser are not trusted', () => {
    const words = wordList(40)

    test.each([
      ['no answers at all', undefined],
      ['a choice that is not text', { answers: [{ choice: 1, wordId: 1 }] }],
      ['a very long choice', { answers: [{ choice: 'x'.repeat(301), wordId: 1 }] }],
      ['a word that does not exist, or that the test never asks', { answers: [{ choice: null, wordId: 99999 }] }],
      ['a word of a batch the test did not ask about', { answers: [{ choice: null, wordId: 1 }] }],
    ])('%s', async (_label, input) => {
      const service = new PlacementTestService(new InMemoryPlacementWords(words))
      expect(await service.next(input)).toEqual({ kind: 'invalid' })
    })

    test('the same word twice', async () => {
      const service = new PlacementTestService(new InMemoryPlacementWords(words))
      const first = await service.next({ answers: [] })
      if (first.kind !== 'question') throw new Error(first.kind)
      const answer = { choice: null, wordId: first.question.wordId }

      expect((await service.next({ answers: [answer] })).kind).toBe('question')
      expect(await service.next({ answers: [answer, answer] })).toEqual({ kind: 'invalid' })
    })

    test('more than 30 answers are refused before any word is looked up', async () => {
      const port = new InMemoryPlacementWords(words)
      const lookUp = vi.spyOn(port, 'findByIds')
      const answers = Array.from({ length: 31 }, (_, index) => ({ choice: null, wordId: index + 1 }))

      expect(await new PlacementTestService(port).next({ answers })).toEqual({ kind: 'invalid' })
      expect(lookUp).not.toHaveBeenCalled()
    })
  })
})
