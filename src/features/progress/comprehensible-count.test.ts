import { describe, expect, test } from 'vitest'

import { countComprehensibleSentences, type JudgedSentence } from './comprehensible-count'

/** A sentence's tokens: a word id links the token to that word; null is a token linked to no word. */
function sentence(kind: JudgedSentence['kind'], words: (null | number)[]): JudgedSentence {
  return { kind, tokens: words.map((word, index) => ({ end: index * 5 + 4, start: index * 5, word })) }
}

describe('comprehensible sentences', () => {
  test('counts the example and reading sentences in which at most one list word is new', () => {
    const known = new Set([1, 2, 3])

    const counts = countComprehensibleSentences(
      [
        sentence('example', [1, 2, 3]), // every word known
        sentence('example', [1, 2, 9]), // one new word: i+1
        sentence('example', [1, 9, 9]), // the same new word twice
        sentence('example', [1, 8, 9]), // two new words
        sentence('example', [1, null]), // a word Wörter's list lacks (a name, a rare word)
        sentence('reading', [2, 3, 7]),
        sentence('reading', [7, 8]),
      ],
      known,
    )

    expect(counts).toEqual({ examples: 3, reading: 1 })
  })

  test('counts nothing in a sentence without token links: it cannot be judged', () => {
    expect(countComprehensibleSentences([sentence('example', [])], new Set([1]))).toEqual({
      examples: 0,
      reading: 0,
    })
  })
})
