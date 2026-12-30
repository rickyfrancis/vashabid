import { expect, test } from 'vitest'

import { numbered, piecesOf } from './mark'

const why = { english: 'Why.', german: 'Warum.' }
const correction = (quote: string, better: string, importance: 'high' | 'low' | 'medium' = 'medium') => ({ better, importance, quote, why })
const text = 'Sehr geehrte Frau Lorenz,\n\nich kann nicht kommen, weil ich bin krank. Ich  habe eine Fieber.\nIch bin krank.'

const corrected = (letter: string, corrections: ReturnType<typeof numbered>) =>
  piecesOf(letter, corrections).map((piece) => (piece.correction ? piece.correction.better : piece.text)).join('')

test('numbers the corrections in the order of the text, whatever their importance, and cuts the text at them', () => {
  const found = numbered(text, [correction('habe eine Fieber', 'habe Fieber', 'high'), correction('weil ich bin krank', 'weil ich krank bin')])
  expect(found.map(({ number, quote }) => [number, quote])).toEqual([[1, 'weil ich bin krank'], [2, 'habe eine Fieber']])
  const pieces = piecesOf(text, found)
  expect(pieces.map((piece) => piece.text).join('')).toBe(text)
  expect(pieces.filter((piece) => piece.correction).map((piece) => piece.text)).toEqual(['weil ich bin krank', 'habe eine Fieber'])
  expect(corrected(text, found)).toBe('Sehr geehrte Frau Lorenz,\n\nich kann nicht kommen, weil ich krank bin. Ich  habe Fieber.\nIch bin krank.')
})

test('finds a passage over a line break, with other spaces and other quotation marks', () => {
  const letter = 'Er sagt „Guten\n  Tag“ und geht.'
  const [found] = numbered(letter, [correction('sagt "Guten Tag"', 'sagte: „Guten Tag“')])
  expect(letter.slice(found.at!.start, found.at!.end)).toBe('sagt „Guten\n  Tag“')
})

test('marks whole words only, and an emoji before a passage moves nothing', () => {
  const letter = '😀 Meine Frau in Berlin. Die Frau in Ber.'
  const [found] = numbered(letter, [correction('Frau in Ber', 'Frau in Bern')])
  expect(letter.slice(found.at!.start)).toBe('Frau in Ber.')
})

test('the same mistake twice is marked in both places', () => {
  const letter = 'Ich bin gut. Ich bin gut.'
  const found = numbered(letter, [correction('Ich bin gut', 'Mir geht es gut'), correction('Ich bin gut', 'Mir geht es gut')])
  expect(found.map(({ at }) => at!.start)).toEqual([0, 13])
})

test('of two that overlap, the more important one is marked and the other stays in the list, last', () => {
  const found = numbered(text, [correction('weil ich bin krank', 'weil ich krank bin', 'high'), correction('nicht kommen, weil ich bin', 'nicht kommen, weil ich', 'low'), correction('habe eine Fieber', 'habe Fieber', 'low')])
  expect(found.map(({ at, number, quote }) => [number, quote, at !== null])).toEqual([
    [1, 'weil ich bin krank', true],
    [2, 'habe eine Fieber', true],
    [3, 'nicht kommen, weil ich bin', false],
  ])
})

test('does not double the sign the text goes on with', () => {
  const found = numbered('Ich bin krank gestern. Danke', [correction('bin krank gestern', 'war gestern krank.')])
  expect(corrected('Ich bin krank gestern. Danke', found)).toBe('Ich war gestern krank. Danke')
})

test('a text without corrections is one piece', () => {
  expect(piecesOf('Hallo', numbered('Hallo', []))).toEqual([{ correction: null, text: 'Hallo' }])
})

test('puts one sentence sign in the place of another', () => {
  const letter = 'Können Sie mir bitte helfen. Danke, tschüss.'
  expect(corrected(letter, numbered(letter, [correction('mir bitte helfen', 'mir bitte helfen?')]))).toBe('Können Sie mir bitte helfen? Danke, tschüss.')
  // A comma after an abbreviation is no such sign.
  const other = 'Ich lerne zb, dann esse ich.'
  expect(corrected(other, numbered(other, [correction('lerne zb', 'lerne z. B.')]))).toBe('Ich lerne z. B., dann esse ich.')
})

test('a passage that stands there twice is the one after the correction before, whatever the importance', () => {
  const letter = 'Ich habe ein Termin. Gestern ich war da. Morgen ich habe ein Termin.'
  const found = numbered(letter, [correction('Gestern ich war', 'Gestern war ich'), correction('habe ein Termin', 'habe einen Termin', 'high')])
  expect(found.map(({ at }) => at!.start)).toEqual([21, 52])
  const twice = numbered(letter, [correction('ein Termin', 'einen Termin', 'low'), correction('ein Termin', 'einen Arzttermin', 'high')])
  expect(corrected(letter, twice)).toBe('Ich habe einen Termin. Gestern ich war da. Morgen ich habe einen Arzttermin.')
})
