import { describe, expect, test } from 'vitest'

import { countWords, isTooShort, parseLetter } from './letter'

describe('the words of a letter', () => {
  test.each([
    ['', 0],
    ['  \n ', 0],
    ['Sehr geehrte Frau Lorenz,\n\nich komme nicht.', 7],
    // A dash, a smiley or a list mark is no word; a compound, a date and a time are one each.
    ['Ich – also ich :-) – komme am 14.05. um 10:30 Uhr', 9],
    ['E-Mail-Adresse und O-Saft', 3],
    ["Wie geht's?", 2],
    ['Ich komme nicht.Ich bin krank', 6],
    ['Montag und/oder Dienstag', 4],
    ['Das kostet 3,50 Euro', 4],
    ['ÜBUNG schön', 2],
  ])('%j has %i', (text, words) => {
    expect(countWords(text)).toBe(words)
  })

  test('are too few to judge below 20', () => {
    expect(isTooShort('wort '.repeat(19))).toBe(true)
    expect(isTooShort('wort '.repeat(20))).toBe(false)
  })
})

describe('a letter from the browser', () => {
  const plan = { closing: 'Gruß', greeting: 'Hallo', points: ['a', 'b', 'c', 'd'] }

  test('is taken as it was typed', () => {
    expect(parseLetter({ plan, text: ' Hallo \n' })).toEqual({ plan, text: ' Hallo \n' })
  })

  test('is still one with half an emoji or another character that can not be stored', () => {
    expect(parseLetter({ plan: { ...plan, points: ['a\uD83D', 'b', 'c', 'd'] }, text: 'gut \uDE00 😀\0' })).toEqual({
      plan: { ...plan, points: ['a\uFFFD', 'b', 'c', 'd'] },
      text: 'gut \uFFFD 😀\uFFFD',
    })
  })

  test.each([
    [null],
    [{ plan, text: 7 }],
    [{ plan: null, text: '' }],
    [{ plan: { ...plan, points: ['a'] }, text: '' }],
    [{ plan: { ...plan, greeting: 'x'.repeat(301) }, text: '' }],
    [{ plan, text: 'x'.repeat(4001) }],
  ])('is refused when it is none', (sent) => {
    expect(parseLetter(sent)).toBeNull()
  })
})
