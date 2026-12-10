import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Phrases } from '../../../collections/Phrases'
import { Words } from '../../../collections/Words'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { importFingerprintOf } from '../worter-import/imported-collection'
import { importedPhrases } from '../worter-import/phrases'

type Row = Record<string, unknown>

function fieldsOf(fields: Field[], prefix = ''): (Field & { path: string })[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields), prefix)
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields, prefix)
    if ((field.type === 'group' || field.type === 'array') && 'name' in field) {
      return [{ ...field, path: `${prefix}${field.name}` }, ...fieldsOf(field.fields, `${prefix}${field.name}.`)]
    }
    return 'name' in field ? [{ ...field, path: `${prefix}${field.name}` }] : []
  })
}

function namedField(path: string, fields: Field[] = Phrases.fields) {
  const field = fieldsOf(fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function optionValues(path: string): string[] {
  return (namedField(path) as { options: ({ value: string } | string)[] }).options.map((option) =>
    typeof option === 'string' ? option : option.value,
  )
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

const imported: Row = {
  english: { terms: [{ term: "I'm sorry" }] },
  example: {
    englishTranslation: "I'm sorry I'm late.",
    germanSentence: 'Es tut mir leid, dass ich zu spät bin.',
    kind: 'learner-sentence',
    sourceId: 1234,
  },
  germanNote: 'Entschuldigung',
  importKey: 'es tut mir leid',
  measures: { leipzigFrequency: 812, leipzigUnit: 'tut mir leid', match: 'sequence', sort: 33, tatoebaCount: 1500 },
  phrase: 'es tut mir leid',
  type: 'fixed-phrase',
  types: ['fixed-phrase', 'expression'],
  usageLabels: [],
  variants: [{ variant: 'tut mir leid' }],
  words: [
    { headword: false, word: 6 },
    { headword: true, word: 145 },
  ],
}

type BeforeChange = NonNullable<NonNullable<typeof Phrases.hooks>['beforeChange']>[number]

async function save(data: Row) {
  const originalDoc = { ...imported, id: 1, ...importFingerprintOf(importedPhrases, imported) }
  let result = data
  for (const hook of (Phrases.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection: Phrases,
      context: {},
      data: result,
      operation: 'update',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

describe('phrases collection', () => {
  test('holds the phrase, variants, English, German note, type, usage labels, example and its words, with drafts', () => {
    expect(Phrases.slug).toBe('phrases')
    expect(Phrases.versions).toMatchObject({ drafts: expect.anything() })
    expect(namedField('phrase')).toMatchObject({ index: true, required: true, type: 'text' })
    expect(namedField('slug')).toMatchObject({ type: 'text' })
    expect(namedField('variants')).toMatchObject({ type: 'array' })
    expect(namedField('variants.variant')).toMatchObject({ required: true, type: 'text' })
    expect(namedField('english.terms.term')).toMatchObject({ required: true, type: 'text' })
    expect(namedField('germanNote')).toMatchObject({ type: 'textarea' })
    expect(optionValues('type')).toEqual(['expression', 'fixed-phrase', 'idiom', 'proverb', 'greeting', 'saying', 'phrase'])
    expect(namedField('type')).toMatchObject({ index: true, required: true, type: 'select' })
    expect(namedField('types')).toMatchObject({ hasMany: true, type: 'select' })
    expect(namedField('usageLabels')).toMatchObject({ hasMany: true, type: 'select' })
    expect(optionValues('usageLabels')).toEqual(expect.arrayContaining(['outdated', 'regional', 'historical']))
    expect(namedField('example.germanSentence')).toMatchObject({ type: 'textarea' })
    expect(namedField('example.englishTranslation')).toMatchObject({ type: 'textarea' })
    expect(optionValues('example.kind')).toEqual([
      'learner-sentence',
      'dictionary-example',
      'film-tv-line',
      'news-sentence',
    ])
    expect(namedField('example.sourceId')).toMatchObject({ type: 'number' })
    // The word page's query: phrases with a word, by an index on the word.
    expect(namedField('words.word')).toMatchObject({ index: true, relationTo: 'words', required: true, type: 'relationship' })
    expect(namedField('words.headword')).toMatchObject({ type: 'checkbox' })
  })

  test("Wörter's measured figures are read-only; its frequency rank is indexed for the phrase list", () => {
    const measures = namedField('measures')
    if (measures.type !== 'group') throw new Error('measures must be a group')
    expect(measures.admin).toMatchObject({ readOnly: true })
    expect(measures.access?.create?.({} as never)).toBe(false)
    expect(measures.access?.update?.({} as never)).toBe(false)
    expect(namedField('measures.sort')).toMatchObject({ index: true, type: 'number' })
    for (const path of ['measures.tatoebaCount', 'measures.leipzigFrequency']) {
      expect(namedField(path)).toMatchObject({ type: 'number' })
    }
    expect(namedField('measures.leipzigUnit')).toMatchObject({ type: 'text' })
    expect(optionValues('measures.match')).toEqual(['sequence', 'tight', 'window'])
    expect(Phrases.defaultSort).toBe('measures.sort')
  })

  test('the import key is read-only: only the Wörter import writes it', async () => {
    const field = namedField('importKey')
    if (!('access' in field) || !('admin' in field)) throw new Error('Unexpected importKey')
    expect(field.admin?.readOnly).toBe(true)
    expect(await field.access?.update?.(accessArgs(user('admin')))).toBe(false)
    expect(field).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping and an archive instead of deletion", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('lifecycleStatus')).toMatchObject({ defaultValue: 'active', index: true, type: 'select' })
  })

  test('anyone reads active published phrases; editors write drafts; only admins delete', async () => {
    expect(await Phrases.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await Phrases.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await Phrases.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(Phrases.hooks?.beforeOperation).toContain(enforceEditorDrafts)
  })

  test('a save that changes an imported field marks the phrase edited', async () => {
    expect((await save({ germanNote: 'Entschuldigung' })).edited).toBe(false)
    expect((await save({ germanNote: 'Entschuldigung, Bedauern' })).edited).toBe(true)
  })
})

describe("words collection: a word's main phrase", () => {
  test('a group of its own with the phrase and its English', () => {
    expect(namedField('mainPhrase', Words.fields)).toMatchObject({ type: 'group' })
    expect(namedField('mainPhrase.phrase', Words.fields)).toMatchObject({ type: 'text' })
    expect(namedField('mainPhrase.english', Words.fields)).toMatchObject({ type: 'text' })
  })
})
