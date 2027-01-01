import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { wordUsageLabels } from '../../features/words/constants'
import { fingerprintOf } from '../worter-import/imported-collection'
import { importedWords } from '../worter-import/words'

type Row = Record<string, unknown>
type BeforeChange = NonNullable<NonNullable<typeof Words.hooks>['beforeChange']>[number]

function findField(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if (field.type === 'tabs') {
      const nested = findField(field.tabs.flatMap((tab) => tab.fields), name)
      if (nested) return nested
    }
    // Not into groups: english.meanings is another field than the word's meanings.
    if (field.type === 'collapsible' || field.type === 'row') {
      const nested = findField(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

function arrayField(fields: Field[], name: string) {
  const field = findField(fields, name)
  if (!field || field.type !== 'array') throw new Error(`Missing array field: ${name}`)
  return field
}

function subField(fields: Field[], name: string) {
  const field = findField(fields, name)
  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

/** Runs the collection's beforeChange hooks as Payload does on a save. */
async function save(data: Row, originalDoc?: Row): Promise<Row> {
  let result = data
  for (const hook of (Words.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = await hook({
      collection: Words,
      context: {},
      data: result,
      operation: originalDoc ? 'update' : 'create',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])
  }
  return result
}

const meaningIDs = (data: Row) => (data.meanings as Row[]).map((meaning) => meaning.meaningId)

const stored: Row = {
  headword: 'machen',
  id: 41,
  lemma: 'machen',
  meanings: [
    { definitionGerman: 'tun', id: 'row-a', meaningId: 'aaaaaaaaaaaaaaa1' },
    { definitionGerman: 'herstellen', id: 'row-b', meaningId: 'aaaaaaaaaaaaaaa2' },
    { definitionGerman: 'koten', id: 'row-c', meaningId: 'aaaaaaaaaaaaaaa3' },
  ],
  wordType: 'verb',
}

describe('words collection: meanings', () => {
  test('holds meanings with a read-only meaning id, German definition, English terms and gloss, qualifier, usage labels and homograph', () => {
    const meanings = arrayField(Words.fields, 'meanings')

    const meaningId = subField(meanings.fields, 'meaningId')
    expect(meaningId).toMatchObject({ admin: { readOnly: true }, type: 'text' })
    for (const name of ['definitionGerman', 'englishGloss', 'qualifier', 'homograph']) {
      expect(subField(meanings.fields, name)).toBeDefined()
    }
    expect(arrayField(meanings.fields, 'englishTerms').fields).toEqual([
      expect.objectContaining({ name: 'term', required: true, type: 'text' }),
    ])
    expect(subField(meanings.fields, 'usageLabels')).toMatchObject({
      hasMany: true,
      options: wordUsageLabels.map((value) => expect.objectContaining({ value })),
      type: 'select',
    })
  })

  test('a meaning holds its topic tags (#235)', () => {
    expect(subField(arrayField(Words.fields, 'meanings').fields, 'topicTags')).toMatchObject({
      hasMany: true,
      relationTo: 'topic-tags',
      type: 'relationship',
    })
  })

  test("holds the word's synonyms and antonyms, each pointing at its meaning id (none for the word as a whole)", () => {
    const synonyms = arrayField(Words.fields, 'synonyms')

    expect(subField(synonyms.fields, 'kind')).toMatchObject({
      options: [expect.objectContaining({ value: 'synonym' }), expect.objectContaining({ value: 'antonym' })],
      required: true,
      type: 'select',
    })
    expect(subField(synonyms.fields, 'meaningId')).toMatchObject({ type: 'text' })
    expect(subField(synonyms.fields, 'usageLabels')).toMatchObject({ hasMany: true, type: 'select' })
    for (const name of ['term', 'flagged', 'linkedWord']) {
      expect(subField(synonyms.fields, name)).toBeDefined()
    }
  })

  test("holds the word's top synonyms and antonyms", () => {
    const top = arrayField(Words.fields, 'topSynonyms')
    for (const name of ['kind', 'term', 'usageLabels', 'linkedWord']) {
      expect(subField(top.fields, name)).toBeDefined()
    }
  })

  test('nests no array two levels deep with a many-valued select, which Payload cannot store with versions', () => {
    const meanings = arrayField(Words.fields, 'meanings')
    const nestedArrays = meanings.fields.filter((field) => field.type === 'array')
    for (const nested of nestedArrays) {
      if (nested.type !== 'array') continue
      expect(nested.fields.some((field) => field.type === 'select' && field.hasMany)).toBe(false)
    }
  })
})

describe('words collection: meaning ids', () => {
  test('reordering meanings keeps each meaning its id', async () => {
    const [a, b, c] = stored.meanings as Row[]

    const saved = await save({ ...stored, meanings: [c, a, b] }, stored)

    expect(meaningIDs(saved)).toEqual(['aaaaaaaaaaaaaaa3', 'aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2'])
  })

  test('rewriting a meaning keeps its id', async () => {
    const [a, b, c] = stored.meanings as Row[]

    const saved = await save({ ...stored, meanings: [{ ...a, definitionGerman: 'erledigen' }, b, c] }, stored)

    expect(meaningIDs(saved)).toEqual(['aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2', 'aaaaaaaaaaaaaaa3'])
  })

  test('a save cannot change or drop the id of a meaning it keeps', async () => {
    const [a, b, c] = stored.meanings as Row[]
    const withoutID = Object.fromEntries(Object.entries(b).filter(([key]) => key !== 'meaningId'))

    const saved = await save(
      { ...stored, meanings: [{ ...c, meaningId: 'ffffffffffffffff' }, a, withoutID] },
      stored,
    )

    expect(meaningIDs(saved)).toEqual(['aaaaaaaaaaaaaaa3', 'aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2'])
  })

  test("a duplicated meaning moved above its original gets a new id; the original keeps its own", async () => {
    const [a, b, c] = stored.meanings as Row[]
    // Payload's "Duplicate" copies the row with its fields, under a new row id.
    const copy = { ...a, id: 'row-copy' }

    const saved = await save({ ...stored, meanings: [copy, a, b, c] }, stored)

    const [copyID, ...rest] = meaningIDs(saved)
    expect(rest).toEqual(['aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2', 'aaaaaaaaaaaaaaa3'])
    expect(copyID).toMatch(/^[0-9a-f]{16}$/)
    expect(rest).not.toContain(copyID)
  })

  test('a meaning an editor adds gets a fixed id of its own', async () => {
    const saved = await save(
      { ...stored, meanings: [...(stored.meanings as Row[]), { definitionGerman: 'neu' }] },
      stored,
    )

    const ids = meaningIDs(saved)
    expect(ids.slice(0, 3)).toEqual(['aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2', 'aaaaaaaaaaaaaaa3'])
    expect(ids[3]).toMatch(/^[0-9a-f]{16}$/)
    expect(new Set(ids).size).toBe(4)
  })

  test('a new word written in Vashabid gets ids for its meanings; the import keeps the ids it brings', async () => {
    const created = await save({ headword: 'neu', meanings: [{ definitionGerman: 'x' }, { definitionGerman: 'y' }] })
    const imported = await save({
      headword: 'machen',
      meanings: [{ definitionGerman: 'tun', meaningId: 'aaaaaaaaaaaaaaa1' }],
    })

    expect(meaningIDs(created)).toEqual([expect.stringMatching(/^[0-9a-f]{16}$/), expect.stringMatching(/^[0-9a-f]{16}$/)])
    expect(new Set(meaningIDs(created)).size).toBe(2)
    expect(meaningIDs(imported)).toEqual(['aaaaaaaaaaaaaaa1'])
  })

  test('a reorder makes an imported word an edited document', async () => {
    const [a, b, c] = stored.meanings as Row[]
    const importedWord: Row = { ...stored, _status: 'published', importKey: 'machen|verb' }
    const original = { ...importedWord, importFingerprint: fingerprintOf(importedWords, importedWord) }

    expect((await save({ ...original }, original)).edited).toBe(false)
    expect((await save({ ...original, meanings: [c, a, b] }, original)).edited).toBe(true)
  })
})
