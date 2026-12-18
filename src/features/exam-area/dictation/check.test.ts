import { describe, expect, test } from 'vitest'

import { checkDictation } from './check'

const marks = (expected: string, given: string) => checkDictation(expected, given).words.map(({ given: written, mark, word }) => [word, written, mark])

describe('a dictation sentence, word by word (#146)', () => {
  test('what is written as it is said is right', () => {
    expect(checkDictation('Sie können es am Donnerstag ab 9:30 Uhr holen.', 'Sie können es am Donnerstag ab 9:30 Uhr holen')).toMatchObject({ isRight: true })
  })

  test('a number is right in digits or in words', () => {
    expect(checkDictation('Es kostet 12,50 €.', 'Es kostet zwölf Euro fünfzig.').isRight).toBe(true)
    expect(checkDictation('Kommen Sie um neun Uhr dreißig.', 'Kommen Sie um 9:30 Uhr.').isRight).toBe(true)
    expect(checkDictation('Am 3.4. ist der Kurs.', 'Am dritten Vierten ist der Kurs.').isRight).toBe(true)
  })

  test('a number, time, price or name that is not exactly so is wrong', () => {
    expect(marks('Ab 9:30 Uhr.', 'Ab 9:13 Uhr.')).toEqual([
      ['ab', 'Ab', 'right'],
      ['neun', 'neun', 'right'],
      ['uhr', 'Uhr', 'right'],
      ['dreißig', 'dreizehn', 'wrong'],
    ])
    expect(checkDictation('Es kostet 12,50 €.', 'Es kostet 12,15 €.').isRight).toBe(false)
    expect(checkDictation('Rufen Sie Frau Becker an.', 'Rufen Sie Frau Bäcker an.').isRight).toBe(false)
    expect(checkDictation('Rufen Sie Frau Becker an.', 'Rufen Sie Frau Becker an.').isRight).toBe(true)
  })

  test('case and ß or ss are hints, and the sentence is still right', () => {
    const { isRight, words } = checkDictation('Die Straße ist morgen gesperrt.', 'die strasse ist Morgen gesperrt')
    expect(isRight).toBe(true)
    expect(words.map(({ hints, mark }) => [mark, hints])).toEqual([
      ['hint', ['case']],
      ['hint', ['case', 'ss']],
      ['right', []],
      ['hint', ['case']],
      ['right', []],
    ])
  })

  test.each([
    ['Wir treffen uns um 9:30 Uhr.', 'wir treffen uns um 9:30 uhr.', 'uhr'],
    ['Das kostet 12,50 Euro.', 'das kostet 12,50 euro.', 'euro'],
    ['Das kostet 12,50 €.', 'das kostet zwölf euro fünfzig', 'euro'],
    ['Wir sehen uns am 1. Mai.', 'wir sehen uns am 1. mai', 'mai'],
  ])('a unit or month in small letters is read as one, and right with a hint: %s', (sentence, given, word) => {
    const checked = checkDictation(sentence, given)
    expect(checked.isRight).toBe(true)
    expect(checked.words.find(({ given: written }) => written === word)).toMatchObject({ hints: ['case'], mark: 'hint' })
  })

  test('a number before a sentence the learner begins in small letters is still the number (#162)', () => {
    const marks = (written: string, given: string) => checkDictation(written, given).words.map(({ mark, word }) => `${word}:${mark}`)
    expect(marks('Mein Zimmer ist Nummer 12. Bis bald!', 'Mein Zimmer ist Nummer 12. bis bald!')).toEqual([
      'mein:right', 'zimmer:right', 'ist:right', 'nummer:right', 'zwölf:right', 'bis:hint', 'bald:right',
    ])
  })

  test('letters written as two code points, as some keyboards do, are the same letters', () => {
    const decomposed = 'Frau Müller kommt um 9 Uhr.'.normalize('NFD')
    expect(checkDictation('Frau Müller kommt um 9 Uhr.', decomposed)).toMatchObject({ isRight: true })
    expect(checkDictation(decomposed, 'Frau Müller kommt um 9 Uhr.')).toMatchObject({ isRight: true })
    expect(checkDictation('Frau Müller kommt um 9 Uhr.', decomposed).words.every(({ mark }) => mark === 'right')).toBe(true)
  })

  test('another word, a missing or an added one is wrong', () => {
    expect(marks('Der Bus fährt heute nicht.', 'Der Zug fährt heute nicht mehr')).toEqual([
      ['der', 'Der', 'right'],
      ['bus', 'Zug', 'wrong'],
      ['fährt', 'fährt', 'right'],
      ['heute', 'heute', 'right'],
      ['nicht', 'nicht', 'right'],
      [null, 'mehr', 'added'],
    ])
    expect(marks('Der Bus fährt heute nicht.', 'Der Bus fährt nicht')[3]).toEqual(['heute', null, 'missing'])
    expect(checkDictation('Der Bus fährt heute nicht.', 'Der Bus fährt nicht').isRight).toBe(false)
  })

  test('says which words are a number, time, date, price or name', () => {
    expect(checkDictation('Am Montag um 8 Uhr.', '').words.filter(({ isKey }) => isKey).map(({ word }) => word)).toEqual(['montag', 'acht', 'uhr'])
  })

  test('nothing written is nothing right, and a very long text is not looked at', () => {
    expect(checkDictation('Ab 9 Uhr.', '   ')).toMatchObject({ isRight: false })
    expect(checkDictation('Ab 9 Uhr.', 'a '.repeat(2000)).words).toHaveLength(3)
  })
})
