import { describe, expect, test, vi } from 'vitest'

import fixtureWords from '@/lib/worter-import/fixture/words.json'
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

/** The words of the seed fixture the test can ask, as the repository reads them. */
const fixture: PlacementWord[] = (
  fixtureWords as (Omit<PlacementWord, 'id' | 'meanings'> & { englishTerms: string[]; lemma: string })[]
)
  .map((word, index, all) => ({
    ...word,
    id: index + 1,
    meanings: [word, ...all.filter((other) => other !== word && other.headword === word.headword)].flatMap(
      ({ englishTerms }) => englishTerms,
    ),
  }))
  .filter(({ englishTerms, lemma }) => englishTerms[0] && englishTerms[0].toLowerCase() !== lemma.toLowerCase())

/** Takes the whole test; answers are checked by the service, from the options it showed. */
async function takeTest(words: PlacementWord[], knows: (word: PlacementWord) => boolean) {
  const service = new PlacementTestService(new InMemoryPlacementWords(words))
  const answers: GivenAnswer[] = []
  const questions: { options: string[]; word: PlacementWord }[] = []
  for (;;) {
    const result = await service.next({ answers })
    if (result.kind !== 'question') return { asked: questions.map(({ word }) => word), questions, result }
    expect(result.number).toBe(answers.length + 1)
    const word = words.find(({ id }) => id === result.question.wordId)!
    const right = result.question.options.find((option) => word.meanings.includes(option))!
    questions.push({ options: result.question.options, word })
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

  test('on the seed fixture no question mixes parts of speech: another word of the batch is asked', async () => {
    const isOfKind = (option: string, { wordType }: PlacementWord) =>
      fixture.some(({ meanings, wordType: other }) => meanings[0] === option && other === wordType)

    for (let run = 0; run < 100; run++) {
      for (const known of [0, 1, 74]) {
        const { questions } = await takeTest(fixture, (word) => word.batch <= known)
        for (const { options, word } of questions) {
          expect(
            options.filter((option) => !isOfKind(option, word)),
            `${word.headword}: ${options.join(', ')}`,
          ).toEqual([])
        }
      }
    }
  })

  test('a word with too few of its kind comes last, with options of other kinds, and the group still ends', async () => {
    // Batch 1 holds a numeral, a particle and four nouns; a group is five words.
    const words = wordList(2, 6).map((word) => ({
      ...word,
      wordType: word.id === 1 ? ('numeral' as const) : word.id === 2 ? ('particle' as const) : ('noun' as const),
    }))
    for (let run = 0; run < 50; run++) {
      let number = 0
      // One wrong answer, so that the group takes all five.
      const { questions, result } = await takeTest(words, () => ++number !== 2)

      expect(questions.map(({ word }) => word.wordType === 'noun')).toEqual([true, true, true, true, false])
      expect(questions[4].options).toHaveLength(4)
      expect(result).toEqual({ batch: 2, kind: 'suggestion', wordsBefore: 6 })
    }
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
