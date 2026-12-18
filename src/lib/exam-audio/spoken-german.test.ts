import { describe, expect, it } from 'vitest'

import { spokenGerman } from './spoken-german'

describe('German as it is said, before speech', () => {
  it.each([
    ['Der Kurs beginnt um 9:30.', 'Der Kurs beginnt um neun Uhr dreißig.'],
    ['Der Kurs beginnt um 9:30 Uhr.', 'Der Kurs beginnt um neun Uhr dreißig.'],
    ['ab 14.05 Uhr', 'ab vierzehn Uhr fünf'],
    ['bis 18:00', 'bis achtzehn Uhr'],
  ])('reads the time in %s', (written, said) => {
    expect(spokenGerman(written)).toBe(said)
  })

  it.each([
    ['Das kostet 12,50 €.', 'Das kostet zwölf Euro fünfzig.'],
    ['Das kostet 12,50 Euro.', 'Das kostet zwölf Euro fünfzig.'],
    ['nur 3 €', 'nur drei Euro'],
    ['für 1 €', 'für ein Euro'],
    ['für 0,99 €', 'für neunundneunzig Cent'],
    ['Miete: 1.250,00 €', 'Miete: tausendzweihundertfünfzig Euro'],
  ])('reads the price in %s', (written, said) => {
    expect(spokenGerman(written)).toBe(said)
  })

  it.each([
    ['Wir sehen uns am 3.4.', 'Wir sehen uns am dritten Vierten.'],
    ['Heute ist der 3.4.', 'Heute ist der dritte Vierte.'],
    ['vom 21.12.2026 an', 'vom einundzwanzigsten Zwölften zweitausendsechsundzwanzig an'],
    ['am 1. Mai', 'am ersten Mai'],
    ['am 3.Mai', 'am dritten Mai'],
    ['vom 2. bis 5. Mai', 'vom zweiten bis fünften Mai'],
    ['vom 2. bis zum 5. Juni', 'vom zweiten bis zum fünften Juni'],
  ])('reads the date in %s', (written, said) => {
    expect(spokenGerman(written)).toBe(said)
  })

  it.each([
    ['Zimmer 23', 'Zimmer dreiundzwanzig'],
    ['Linie 7 und 117', 'Linie sieben und hundertsiebzehn'],
    ['seit 1998', 'seit neunzehnhundertachtundneunzig'],
    ['20 % billiger', 'zwanzig Prozent billiger'],
    ['Telefon 0176 305', 'Telefon null eins sieben sechs dreihundertfünf'],
    ['Gleis 2b', 'Gleis zwei b'],
    ['Raum B27', 'Raum B siebenundzwanzig'],
    ['Bus M41 bis Haltestelle', 'Bus M einundvierzig bis Haltestelle'],
  ])('reads the number in %s', (written, said) => {
    expect(spokenGerman(written)).toBe(said)
  })

  it.each([
    ['Das Büro ist im 2. Stock.', 'Das Büro ist im zweiten Stock.'],
    ['Die 3. Tür links.', 'Die dritte Tür links.'],
    ['zum 10. Geburtstag', 'zum zehnten Geburtstag'],
    ['Das kostet 25. Danke!', 'Das kostet fünfundzwanzig. Danke!'],
    ['Kapitel 4. Dann', 'Kapitel vier. Dann'],
  ])('reads an ordinal before a noun, after an article or preposition, in %s', (written, said) => {
    expect(spokenGerman(written)).toBe(said)
  })

  it('reads an ordinal before "bis" also where speech-to-text wrote it, as no sentence ends there', () => {
    expect(spokenGerman('vom 2. bis 5. Mai', { ordinals: false })).toBe('vom zweiten bis fünften Mai')
  })

  it('reads uhr, euro and months in small letters as such only when asked, for a learner\'s text, keeping their case', () => {
    expect(spokenGerman('um 9:30 uhr, 12,50 euro, am 1. mai', { anyCase: true })).toBe('um neun uhr dreißig, zwölf euro fünfzig, am ersten mai')
    expect(spokenGerman('um 9 uhr')).toBe('um neun uhr')
    expect(spokenGerman('um 9:30 uhr')).toBe('um neun Uhr dreißig uhr')
  })

  it('reads a spelled name with German letter names', () => {
    expect(spokenGerman('Das ist S-C-H-U-L-Z mit Z.')).toBe('Das ist es ce ha u el zett mit Z.')
    expect(spokenGerman('Ich buchstabiere: M-Ü-L-L-E-R.')).toBe('Ich buchstabiere: em ü el el e er.')
  })

  it('reads abbreviations in full', () => {
    expect(spokenGerman('Dr. Weber wohnt in der Hauptstr. 5, Nr. 12, z. B. ab 8 Uhr.')).toBe('Doktor Weber wohnt in der Hauptstraße fünf, Nummer zwölf, zum Beispiel ab acht Uhr.')
  })

  it('leaves text without numbers as it is', () => {
    expect(spokenGerman('Guten Tag, Frau Weber. Um neun Uhr dreißig.')).toBe('Guten Tag, Frau Weber. Um neun Uhr dreißig.')
  })
})
