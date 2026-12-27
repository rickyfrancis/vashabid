import type { Field, Tab } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { collocationPatterns } from '../worter-import/word-relations'

function tabs(): Tab[] {
  const field = Words.fields.find((candidate) => candidate.type === 'tabs')
  if (field?.type !== 'tabs') throw new Error('Words has no tabs')
  return field.tabs
}

function named(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if ((field.type === 'row' || field.type === 'collapsible') && 'fields' in field) {
      const nested = named(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

function relationsTab(): Tab {
  const tab = tabs().find((candidate) => candidate.label === 'Word relations')
  if (!tab) throw new Error('No Word relations tab')
  return tab
}

function arrayField(name: string): Extract<Field, { type: 'array' }> {
  const field = named(relationsTab().fields, name)
  if (field?.type !== 'array') throw new Error(`${name} must be an array`)
  return field
}

describe("words collection: a word's relations (#25)", () => {
  test('keeps the fixed prepositions, collocations, family, compounds and parts on one tab, in that order', () => {
    expect(relationsTab().fields.map((field) => ('name' in field ? field.name : field.type))).toEqual([
      'fixedPrepositions',
      'collocations',
      'wordFamily',
      'compounds',
      'wordParts',
    ])
  })

  test("the measured figures of collocations and fixed prepositions are read-only: only the Wörter import writes them", () => {
    for (const name of ['collocations', 'fixedPrepositions']) {
      const measures = named(arrayField(name).fields, 'measures')
      if (measures?.type !== 'group') throw new Error(`${name} has no measures group`)
      expect(measures.admin).toMatchObject({ readOnly: true })
      expect(measures.access?.create?.({} as never)).toBe(false)
      expect(measures.access?.update?.({} as never)).toBe(false)
    }
  })

  test("a relation example's list words are read-only: the Wörter import finds them, for hiding vulgar words", () => {
    for (const name of ['collocations', 'fixedPrepositions']) {
      const example = named(arrayField(name).fields, 'example')
      if (example?.type !== 'group') throw new Error(`${name} has no example group`)
      const words = named(example.fields, 'words')
      expect(words).toMatchObject({ admin: { readOnly: true }, type: 'json' })
      if (!words || !('access' in words)) throw new Error(`${name} example has no words field with access`)
      expect(words.access?.create?.({} as never)).toBe(false)
      expect(words.access?.update?.({} as never)).toBe(false)
      expect((words as { admin?: { description?: unknown } }).admin?.description).toMatch(/vulgar/)
    }
  })

  test("a collocation's pattern is one of Wörter's, and weak ones are explained as shown only for a word with no others", () => {
    const pattern = named(arrayField('collocations').fields, 'pattern')
    if (pattern?.type !== 'select') throw new Error('pattern must be a select')
    expect(pattern.options.map((option) => (typeof option === 'string' ? option : option.value))).toEqual([
      ...collocationPatterns,
    ])
    const weak = named(arrayField('collocations').fields, 'weak')
    expect(weak?.type).toBe('checkbox')
    expect(String((weak as { admin?: { description?: unknown } }).admin?.description)).toMatch(/only for a word whose collocations are all weak/)
  })

  test('links to list words are import keys, as synonyms are', () => {
    const links: [string, string][] = [
      ['collocations', 'partnerWord'],
      ['wordFamily', 'memberWord'],
      ['compounds', 'compoundWord'],
      ['wordParts', 'partWord'],
    ]
    for (const [array, link] of links) {
      const field = named(arrayField(array).fields, link)
      expect(field?.type).toBe('text')
      expect(String((field as { admin?: { description?: unknown } }).admin?.description)).toMatch(/import key/)
    }
  })

  test('the topic tags field says the Wörter import fills it', () => {
    const relationships = tabs().find((tab) => tab.label === 'Relationships')
    const topicTags = relationships ? named(relationships.fields, 'topicTags') : undefined
    expect(String((topicTags as { admin?: { description?: unknown } }).admin?.description)).toMatch(/Wörter/)
  })
})
