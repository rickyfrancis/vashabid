import { describe, expect, test } from 'vitest'

import { placementQuestion, sharesMeaning, type PlacementWord } from './placement-question'

let ids = 0
function word(headword: string, ...meanings: string[]): PlacementWord {
  ids += 1
  return { batch: 1, headword, id: ids, meanings, rank: ids, wordType: 'verb' }
}

const first = () => 0
const last = () => 0.999

describe('words that share a meaning', () => {
  test.each([
    ['any meaning, not only the first', ['say', 'tell'], ['narrate', 'tell']],
    ['with and without "to", an article or capitals', ['to begin'], ['Begin']],
    ['with a part in brackets', ['belong (to)'], ['belong']],
    ['one meaning inside a longer one', ['finish'], ['finish work']],
    ['short function words', ['to', 'at'], ['in', 'to']],
  ])('%s', (_label, one, other) => {
    expect(sharesMeaning(word('a', ...one), word('b', ...other))).toBe(true)
    expect(sharesMeaning(word('b', ...other), word('a', ...one))).toBe(true)
  })

  test('different meanings are not shared, whatever letters or small words they have in common', () => {
    expect(sharesMeaning(word('a', 'door'), word('b', 'doorman'))).toBe(false)
    expect(sharesMeaning(word('a', 'to run'), word('b', 'to eat'))).toBe(false)
    expect(sharesMeaning(word('a', 'to'), word('b', 'to eat'))).toBe(false)
  })
})

describe('a question', () => {
  const sagen = word('sagen', 'say', 'tell')
  const others = [
    word('erzählen', 'narrate', 'tell'),
    word('laufen', 'run'),
    word('rennen', 'run', 'race'),
    word('essen', 'eat'),
    word('sehen', 'see'),
    word('schlafen', 'sleep'),
  ]

  test('shows the headword and four different English meanings, one of them right', () => {
    for (const random of [first, last, Math.random]) {
      const question = placementQuestion(sagen, others, random)

      expect(question?.headword).toBe('sagen')
      expect(question?.options).toHaveLength(4)
      expect(new Set(question?.options).size).toBe(4)
      expect(question?.options.filter((option) => sagen.meanings.includes(option))).toEqual(['say'])
      expect(question?.options).not.toContain('narrate')
    }
  })

  test('puts the right meaning in any of the four places', () => {
    const places = new Set(
      Array.from({ length: 200 }, () => placementQuestion(sagen, others, Math.random)?.options.indexOf('say')),
    )
    expect([...places].sort()).toEqual([0, 1, 2, 3])
  })

  test('cannot be asked with fewer than three words of another meaning', () => {
    expect(placementQuestion(sagen, others.slice(0, 4), first)).toBeNull()
  })
})
