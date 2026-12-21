import { expect, test } from 'vitest'

import { finishLetter, keyOf, phraseTableIds } from './finish'
import { exampleDraft, exampleLetter } from './test-support/example-letter'

test('gives every sentence its id and the letter its key and order, and nothing else changes', () => {
  const candidate = { register: exampleLetter.register, situation: exampleLetter.situation, title: exampleLetter.title, topic: exampleLetter.topic }
  const letter = finishLetter(exampleDraft(), { ...candidate, points: exampleLetter.points }, { existingKeys: [], order: 1 })
  expect(phraseTableIds(letter).letter).toEqual(exampleLetter)
})

test('numbers the sentences of a longer letter by place: opening o1 o2, points p1s1 p1a1, closing c1 c2', () => {
  const draft = exampleDraft()
  draft.opening.push({ ...draft.opening[0] })
  draft.closing.push({ ...draft.closing[0] })
  draft.sections[0].a2.push({ ...draft.sections[0].a2[0] })
  const letter = finishLetter(draft, { points: exampleLetter.points, register: 'formal', situation: 's', title: 't', topic: 'wohnen' }, { existingKeys: [], order: 4 })
  expect(letter.opening.map(({ id }) => id)).toEqual(['o1', 'o2'])
  expect(letter.closing.map(({ id }) => id)).toEqual(['c1', 'c2'])
  expect(letter.sections[0].a2.map(({ id }) => id)).toEqual(['p1a1', 'p1a2', 'p1a3'])
  expect(letter.order).toBe(4)
})

test.each([
  ['Arzttermin verschieben', 'arzttermin-verschieben'],
  ['Ärger mit der Heizung – Müll & Lärm!', 'aerger-mit-der-heizung-muell-laerm'],
  ['  Straße  ', 'strasse'],
])('makes the key of the title %j: %s', (title, key) => {
  expect(keyOf(title, [])).toBe(key)
})

test('keeps the key unique and within the limits of a key', () => {
  expect(keyOf('Arzttermin', ['arzttermin', 'arzttermin-2'])).toBe('arzttermin-3')
  expect(keyOf('x'.repeat(200), []).length).toBeLessThanOrEqual(60)
  expect(keyOf('???', [])).toBe('brief')
})

test('turns the German sentences of the phrase table into the ids of the B1 sentences, and names an entry that matches none', () => {
  const candidate = { points: exampleLetter.points, register: 'formal' as const, situation: 's', title: 't', topic: 'wohnen' as const }
  const draft = exampleDraft()
  draft.phraseTable = [...draft.phraseTable, { purpose: 'suggest', sentence: 'Ein Satz, den es nicht gibt.' }, { purpose: 'close-letter', sentence: 'Vielen Dank für Ihre Hilfe.' }]
  const { dropped, letter } = phraseTableIds(finishLetter(draft, candidate, { existingKeys: [], order: 1 }))
  expect(letter.phraseTable).toEqual([
    { purpose: 'apologise', sentence: 'p1s1' },
    { purpose: 'close-letter', sentence: 'c1' },
  ])
  expect(dropped).toEqual(['phrase table: "Ein Satz, den es nicht gibt." is no sentence of the B1 letter'])
})
