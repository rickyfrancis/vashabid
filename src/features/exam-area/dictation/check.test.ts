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
    const { isRight, words } = checkDictation('Die Straße ist morgen gesperrt.', 'die Strasse ist Morgen gesperrt')
    expect(isRight).toBe(true)
    expect(words.map(({ hints, mark }) => [mark, hints])).toEqual([
      ['hint', ['case']],
      ['hint', ['ss']],
      ['right', []],
      ['hint', ['case']],
      ['right', []],
    ])
  })

  test('a noun without its capital letter is a mistake of its own', () => {
    const { isRight, words } = checkDictation('Das Haus hat einen Garten.', 'das haus hat einen garten.')
    expect(isRight).toBe(false)
    expect(words.map(({ given, mark, written }) => [given, mark, written])).toEqual([
      ['das', 'hint', 'Das'],
      ['haus', 'capital', 'Haus'],
      ['hat', 'right', 'hat'],
      ['einen', 'right', 'einen'],
      ['garten', 'capital', 'Garten'],
    ])
    expect(checkDictation('Die Straße ist morgen gesperrt.', 'Die strasse ist morgen gesperrt.').words[1]).toMatchObject({ hints: ['ss'], mark: 'capital' })
  })

  test('the first word of each sentence may differ in case, as before', () => {
    const { isRight, words } = checkDictation('Danke für die Hilfe. Bis morgen!', 'danke für die Hilfe. bis morgen!')
    expect(isRight).toBe(true)
    expect(words.map(({ mark }) => mark)).toEqual(['hint', 'right', 'right', 'right', 'hint', 'right'])
  })

  test.each([
    ['after a colon', 'Bitte beachten: Der Kurs fällt aus.', 'Bitte beachten: der Kurs fällt aus.'],
    ['after „', 'Er sagt: „Kommen Sie morgen.“', 'Er sagt: „kommen Sie morgen.“'],
    ['after "', 'Auf dem Schild steht "Bitte klingeln".', 'Auf dem Schild steht "bitte klingeln".'],
    ['after “', 'Sie fragt “Wann kommt der Bus?”', 'Sie fragt “wann kommt der Bus?”'],
    ['after ‚', 'Er schreibt ‚Danke schön‘.', 'Er schreibt ‚danke schön‘.'],
    ["after '", "Sie ruft 'Hallo' durch die Tür.", "Sie ruft 'hallo' durch die Tür."],
    ['after «', 'Er sagt «Bis bald».', 'Er sagt «bis bald».'],
    ['after »', 'Er sagt »Bis bald«.', 'Er sagt »bis bald«.'],
    ['after a line break', 'Liebe Grüße\nDeine Anna', 'Liebe Grüße\ndeine Anna'],
  ])('a word that begins a sentence %s may differ in case, as before (#166)', (_, sentence, given) => {
    const checked = checkDictation(sentence, given)
    expect(checked.words.filter(({ mark }) => mark !== 'right' && mark !== 'hint')).toEqual([])
    expect(checked.isRight).toBe(true)
  })

  test('formal "Sie" inside a sentence is still counted (#166)', () => {
    const checked = checkDictation('Können Sie mir helfen?', 'können sie mir helfen?')
    expect(checked.words.filter(({ mark }) => mark === 'capital')).toEqual([expect.objectContaining({ given: 'sie', written: 'Sie' })])
  })

  test.each([
    ['an apostrophe', "Ich hab' Hunger.", "Ich hab' hunger.", 'hunger'],
    ["an apostrophe after a name", "Hans' Auto ist neu.", "Hans' auto ist neu.", 'auto'],
    ['a closing quote', 'Er sagt „Danke“ Tag für Tag.', 'Er sagt „danke“ tag für Tag.', 'tag'],
    ['a closing "', 'Er sagt "Danke" Tag für Tag.', 'Er sagt "danke" tag für Tag.', 'tag'],
  ])('a noun after %s is still counted: only an opening quote begins a sentence (#166)', (_, sentence, given, word) => {
    const checked = checkDictation(sentence, given)
    expect(checked.words.filter(({ mark }) => mark !== 'right' && mark !== 'hint')).toEqual([expect.objectContaining({ given: word, mark: 'capital' })])
  })

  test.each([
    ['Schreiben Sie eine E-Mail.', 'Schreiben Sie eine e-mail.'],
    ['Schreiben Sie eine E-Mail.', 'Schreiben Sie eine E-mail.'],
    ['Ich habe einen 5-Euro-Schein.', 'Ich habe einen 5-euro-schein.'],
    ['Ich habe einen 5-Euro-Schein.', 'Ich habe einen 5-Euro-schein.'],
  ])('a hyphenated word without a capital letter it has is one mistake: %s as %s (#166)', (sentence, given) => {
    const checked = checkDictation(sentence, given)
    expect(checked.isRight).toBe(false)
    expect(checked.words.filter(({ mark }) => mark !== 'right' && mark !== 'hint')).toEqual([expect.objectContaining({ mark: 'capital' })])
    expect(checkDictation(sentence, sentence).isRight).toBe(true)
  })

  test.each([
    ['Wir treffen uns um 9:30 Uhr.', 'wir treffen uns um 9:30 uhr.', 'uhr'],
    ['Das kostet 12,50 Euro.', 'das kostet 12,50 euro.', 'euro'],
    ['Das kostet 12,50 €.', 'das kostet zwölf euro fünfzig', 'euro'],
    ['Wir sehen uns am 1. Mai.', 'wir sehen uns am 1. mai', 'mai'],
  ])('a unit or month in small letters is read as one, and is a noun without its capital: %s', (sentence, given, word) => {
    const checked = checkDictation(sentence, given)
    expect(checked.isRight).toBe(false)
    expect(checked.words.filter(({ mark }) => mark !== 'right' && mark !== 'hint')).toEqual([expect.objectContaining({ given: word, mark: 'capital' })])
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
