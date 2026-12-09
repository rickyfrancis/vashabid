import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Words } from '../../../collections/Words'
import { importFingerprintOf, isEdited } from '../worter-import/imported-collection'
import { importedWords } from '../worter-import/words'

type Row = Record<string, unknown>
type BeforeChange = NonNullable<NonNullable<typeof Words.hooks>['beforeChange']>[number]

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

const keys = (doc: Row, tier: 'forms' | 'headwords' | 'meanings'): string[] =>
  ((doc.searchIndex as Record<string, { key: string }[]> | undefined)?.[tier] ?? []).map((row) => row.key)

const frau: Row = {
  _status: 'published',
  cefrLevel: 'A1',
  english: { meanings: [{ meaning: 'woman' }] },
  gender: 'die',
  headword: 'die Frau',
  id: 7,
  lemma: 'Frau',
  noun: {
    article: 'die',
    cases: [{ form: 'die Frauen', grammaticalCase: 'nominative', number: 'plural' }],
  },
  wordType: 'noun',
}

function findField(fields: Field[], name: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if (field.type === 'tabs') {
      const nested = findField(field.tabs.flatMap((tab) => tab.fields), name)
      if (nested) return nested
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      const nested = findField(field.fields, name)
      if (nested) return nested
    }
  }
  return undefined
}

describe('the search index of a word', () => {
  test('is derived on every save: a new word gets its forms', async () => {
    const saved = await save(frau)

    expect(keys(saved, 'headwords')).toEqual(expect.arrayContaining(['frau']))
    expect(keys(saved, 'forms')).toEqual(expect.arrayContaining(['frauen']))
    expect(keys(saved, 'meanings')).toEqual(['woman'])
  })

  test("follows an editor's change to a form", async () => {
    const stored = await save(frau)
    const saved = await save(
      {
        noun: {
          article: 'die',
          cases: [{ form: 'die Frauens', grammaticalCase: 'nominative', number: 'plural' }],
        },
      },
      stored,
    )

    expect(keys(saved, 'forms')).toContain('frauens')
    expect(keys(saved, 'forms')).not.toContain('frauen')
  })

  test('keeps the forms a partial update leaves out', async () => {
    const stored = await save(frau)
    const saved = await save({ english: { meanings: [{ meaning: 'wife' }] } }, stored)

    expect(keys(saved, 'forms')).toContain('frauen')
    expect(keys(saved, 'meanings')).toEqual(['wife'])
  })

  test('cannot be typed: whatever a save sends is replaced by the derived index', async () => {
    const saved = await save({ ...frau, searchIndex: { forms: [{ key: 'mann' }], headwords: [], meanings: [] } })

    expect(keys(saved, 'forms')).not.toContain('mann')
    expect(keys(saved, 'forms')).toContain('frauen')
  })

  test('is hidden in the admin, with each key indexed for quick lookup', () => {
    const field = findField(Words.fields, 'searchIndex')
    if (!field || field.type !== 'group') throw new Error('Missing group field: searchIndex')

    expect(field.admin?.hidden).toBe(true)
    for (const tier of ['headwords', 'forms', 'meanings']) {
      const rows = field.fields.find((sub) => 'name' in sub && sub.name === tier)
      if (!rows || rows.type !== 'array') throw new Error(`Missing array field: ${tier}`)
      expect(rows.fields).toEqual([expect.objectContaining({ index: true, name: 'key', type: 'text' })])
    }
  })

  test('is derived, not imported: it is not part of the fingerprint', async () => {
    const imported = { ...frau, importKey: 'Frau|noun', ...importFingerprintOf(importedWords, frau) }
    const reindexed = { ...imported, searchIndex: { forms: [{ key: 'anders' }], headwords: [], meanings: [] } }

    expect(isEdited(importedWords, reindexed)).toBe(false)
  })
})
