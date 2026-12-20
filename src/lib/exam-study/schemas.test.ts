import { describe, expect, test } from 'vitest'

import { checkSchema } from '@/lib/ai/schema'
import { letterSchema, rewriteNote, storedLetterSchema } from './schemas'
import { situationsSchema } from './situations'
import { exampleDraft, exampleLetter } from './test-support/example-letter'

describe('the form of the letter step', () => {
  test('is one a provider can keep to, and takes a study letter without id, order, audio and key', () => {
    expect(() => checkSchema(letterSchema)).not.toThrow()
    expect(letterSchema.safeParse(exampleDraft()).success).toBe(true)
  })

  test.each([
    ['five points', (d: ReturnType<typeof exampleDraft>) => void d.points.push('Noch einer')],
    ['a register nobody has', (d: ReturnType<typeof exampleDraft>) => void ((d as { register: string }).register = 'rude')],
    ['a point 5', (d: ReturnType<typeof exampleDraft>) => void ((d.sections[0] as { point: number }).point = 5)],
    ['three variants in a sentence', (d: ReturnType<typeof exampleDraft>) => void d.sections[0].sentences[0].variants?.push(...Array.from({ length: 2 }, () => ({ options: ['a', 'b'], text: 'x' })))],
    ['three A2 sentences in a point', (d: ReturnType<typeof exampleDraft>) => void d.sections[0].a2.push(structuredClone(d.sections[0].a2[0]), structuredClone(d.sections[0].a2[0]))],
    ['a variant option that is the text itself', (d: ReturnType<typeof exampleDraft>) => void (d.closing[0].variants![0].options = ['Vielen Dank für Ihre Hilfe.', 'Vielen Dank für Ihre Mühe.'])],
    ['two variant options that are the same', (d: ReturnType<typeof exampleDraft>) => void (d.closing[0].variants![0].options = ['Danke sehr.', 'Danke sehr.'])],
    ['a variant with one option', (d: ReturnType<typeof exampleDraft>) => void (d.closing[0].variants![0].options = ['nur eine'])],
    ['an empty German sentence', (d: ReturnType<typeof exampleDraft>) => void (d.opening[0].german = ' ')],
    ['a missing Bangla', (d: ReturnType<typeof exampleDraft>) => void ((d.opening[0] as { bangla?: string }).bangla = undefined)],
  ])('refuses %s', (_what, change) => {
    const draft = exampleDraft()
    change(draft)
    expect(letterSchema.safeParse(draft).success).toBe(false)
  })
})

describe('the form of the situations step', () => {
  test('is one a provider can keep to', () => {
    expect(() => checkSchema(situationsSchema)).not.toThrow()
    const candidate = { points: ['a', 'b', 'c', 'd'], recipient: 'Frau Berger', register: 'formal', situation: 'Schreiben Sie.', topic: 'wohnen' }
    expect(situationsSchema.safeParse({ candidates: [candidate] }).success).toBe(true)
    expect(situationsSchema.safeParse({ candidates: [{ ...candidate, topic: 'wetter' }] }).success).toBe(false)
    expect(situationsSchema.safeParse({ candidates: [{ ...candidate, points: ['a', 'b', 'c'] }] }).success).toBe(false)
  })
})

test('a stored letter has a key of the form of the bundle', () => {
  const stored = { ...exampleLetter }
  expect(storedLetterSchema.safeParse(stored).success).toBe(true)
  for (const key of ['Arzt', 'arzt_termin', '-arzt', 'arzt--termin', 'arzt-']) expect(storedLetterSchema.safeParse({ ...stored, key }).success).toBe(false)
})

test('a note for a rewrite is data, with a name', () => {
  expect(rewriteNote(['a', 'b'])).toEqual({ name: 'problems', text: '- a\n- b' })
})
