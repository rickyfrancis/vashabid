import { describe, expect, test } from 'vitest'

import { markedSentence } from './marked-sentence'

describe('markedSentence', () => {
  test('splits a sentence into text and the [bracketed] wrong parts, brackets dropped', () => {
    expect(markedSentence('Das ist ganz [schon] teuer.')).toEqual([
      { marked: false, text: 'Das ist ganz ' },
      { marked: true, text: 'schon' },
      { marked: false, text: ' teuer.' },
    ])
  })

  test('marks several parts, at the start and at the end', () => {
    expect(markedSentence('[Dein] Maria und [ich]')).toEqual([
      { marked: true, text: 'Dein' },
      { marked: false, text: ' Maria und ' },
      { marked: true, text: 'ich' },
    ])
  })

  test('a sentence without brackets, or with an unclosed one, is plain text', () => {
    expect(markedSentence('Ich bin müde.')).toEqual([{ marked: false, text: 'Ich bin müde.' }])
    expect(markedSentence('Ich bin [müde.')).toEqual([{ marked: false, text: 'Ich bin [müde.' }])
  })
})
