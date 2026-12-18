import { describe, expect, test } from 'vitest'

import { measure } from './measures'

const word = (start: number, end: number, text = 'Wort') => ({ end, start, word: text })

describe('the measures of speaking', () => {
  test('count words per minute over the time spoken, from the first word to the last', () => {
    // 6 words in 4 seconds: 90 a minute. The silence before the first word does not count.
    const words = [word(3, 3.5), word(3.6, 4), word(4.2, 4.8), word(5, 5.5), word(5.6, 6.4), word(6.5, 7)]
    expect(measure([words])).toEqual({ longestPause: null, longPauses: 0, words: 6, wordsPerMinute: 90 })
  })

  test('find the long pauses, two seconds and more between two words, in every recording', () => {
    const first = [word(0, 0.5), word(3, 3.5), word(3.6, 4)]
    const second = [word(1, 1.5), word(1.6, 2), word(6.5, 7)]
    // 3 + 3 words in 4 + 6 seconds.
    expect(measure([first, second])).toEqual({ longestPause: 4.5, longPauses: 2, words: 6, wordsPerMinute: 36 })
  })

  test('have nothing to say without words', () => {
    expect(measure([[], []])).toEqual({ longestPause: null, longPauses: 0, words: 0, wordsPerMinute: null })
    expect(measure([[word(1, 1.4)]])).toEqual({ longestPause: null, longPauses: 0, words: 1, wordsPerMinute: null })
  })
})
