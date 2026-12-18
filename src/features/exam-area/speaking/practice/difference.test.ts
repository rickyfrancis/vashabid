import { describe, expect, test } from 'vitest'

import { difference } from './difference'

describe('the difference between a better sentence and what was said again', () => {
  test('marks the words that are missing and those said instead, word by word', () => {
    expect(difference('Am liebsten fahre ich am Fluss entlang.', 'Am liebsten fahre ich an Fluss.')).toEqual([
      { kind: 'same', word: 'Am' },
      { kind: 'same', word: 'liebsten' },
      { kind: 'same', word: 'fahre' },
      { kind: 'same', word: 'ich' },
      { kind: 'missing', word: 'am' },
      { kind: 'said', word: 'an' },
      { kind: 'same', word: 'Fluss' },
      { kind: 'missing', word: 'entlang.' },
    ])
  })

  test('counts neither capitals, punctuation nor "ss" for "ß" as a difference', () => {
    expect(difference('Ich heiße Ada, und du?', 'ich heisse Ada und du').every(({ kind }) => kind === 'same')).toBe(true)
  })
})
