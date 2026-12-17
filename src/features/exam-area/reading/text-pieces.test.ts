import { describe, expect, test } from 'vitest'

import { provingPassages } from './proving-passages'
import { textPieces } from './text-pieces'

const explanation = (english: string, german = '') => ({ english, german })

describe('the passage that proves an answer (#139)', () => {
  const texts = ['Die Wohnungen bleiben kalt, warmes Wasser haben Sie aber wie immer.', 'Am Mittwoch kommen die Arbeiter. Am Freitag auch.']
  const passages = (english: string, german?: string) =>
    provingPassages(explanation(english, german), texts).map(({ end, start, text }) => [text, texts[text].slice(start, end)])

  test('is what the explanation quotes, where the text has exactly that', () => {
    expect(passages('Only the heating is off: "warmes Wasser haben Sie aber wie immer".')).toEqual([[0, 'warmes Wasser haben Sie aber wie immer']])
    expect(passages('They come.', 'Im Text steht: „Am Mittwoch kommen die Arbeiter“.')).toEqual([[1, 'Am Mittwoch kommen die Arbeiter']])
    expect(passages('They write “warmes Wasser”.')).toEqual([[0, 'warmes Wasser']])
  })

  test('is nothing when the quote is not in the text, only part of a word, or there more than once', () => {
    expect(passages('It says "Warmes Wasser".')).toEqual([])
    expect(passages('"Wohnung" is a flat.')).toEqual([])
    expect(passages('"Am" is a preposition.')).toEqual([])
    expect(passages('The workers come on Wednesday.')).toEqual([])
  })

  test('is marked once when both languages quote it', () => {
    expect(passages('"warmes Wasser"', '„warmes Wasser“')).toHaveLength(1)
  })
})

describe('a German text in pieces', () => {
  test('words that Vashabid has, the gaps and the proving passages are pieces, the rest is plain', () => {
    expect(textPieces('Wir haben Zeit.', { words: [{ end: 9, headword: 'haben', slug: 'haben', start: 4 }] })).toEqual([
      { text: 'Wir ' },
      { text: 'haben', word: { headword: 'haben', slug: 'haben' } },
      { text: ' Zeit.' },
    ])
    expect(textPieces('Sehr {{1}} Damen,\n{{2}} bitte', {})).toEqual([
      { text: 'Sehr ' }, { gap: 1, text: '' }, { text: ' Damen,\n' }, { gap: 2, text: '' }, { text: ' bitte' },
    ])
  })

  test('a passage keeps its words, and one can prove two items', () => {
    const words = [{ end: 9, headword: 'haben', slug: 'haben', start: 4 }]
    expect(textPieces('Wir haben Zeit.', { passages: [{ end: 14, item: 1, start: 4 }, { end: 9, item: 2, start: 4 }], words })).toEqual([
      { text: 'Wir ' },
      { proves: [1, 2], text: 'haben', word: { headword: 'haben', slug: 'haben' } },
      { proves: [1], text: ' Zeit' },
      { text: '.' },
    ])
  })
})
