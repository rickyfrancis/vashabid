import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { Examples } from '../../../collections/Examples'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { WORTER_IMPORT_CONTEXT } from '../worter-import/context'
import { importedExamples } from '../worter-import/examples'
import { importFingerprint } from '../worter-import/fingerprint'

function fieldsOf(fields: Field[], prefix = ''): (Field & { path: string })[] {
  return fields.flatMap((field) => {
    if (field.type === 'tabs') return fieldsOf(field.tabs.flatMap((tab) => tab.fields), prefix)
    if (field.type === 'collapsible' || field.type === 'row') return fieldsOf(field.fields, prefix)
    if (field.type === 'group' && 'name' in field) {
      return [{ ...field, path: `${prefix}${field.name}` }, ...fieldsOf(field.fields, `${prefix}${field.name}.`)]
    }
    return 'name' in field ? [{ ...field, path: `${prefix}${field.name}` }] : []
  })
}

function namedField(path: string) {
  const field = fieldsOf(Examples.fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

type BeforeChange = NonNullable<NonNullable<typeof Examples.hooks>['beforeChange']>[number]

const imported = {
  english: { translation: "I'm not going." },
  germanSentence: 'Ich gehe nicht.',
  importKey: 'gehen|verb|Ich gehe nicht.',
  kind: 'learner-sentence',
  meaningId: 'a1b2c3d4e5f60718',
  news: { articleUrl: null, date: null },
  order: 0,
  recordingUrl: 'https://tatoeba.org/audio/download/745993',
  scores: { otherWordsMaxBatch: 1, unknownWords: 0 },
  word: 34,
}

async function save(
  data: Record<string, unknown>,
  originalDoc: Record<string, unknown> | undefined = {
    ...imported,
    id: 1,
    importFingerprint: importFingerprint(importedExamples.importedValues(imported)),
  },
) {
  let result = data
  for (const hook of (Examples.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = await hook({
      collection: Examples,
      context: {},
      data: result,
      operation: originalDoc ? 'update' : 'create',
      originalDoc,
      req: { context: {} } as PayloadRequest,
    } as unknown as Parameters<BeforeChange>[0])
  }
  return result
}

describe('examples collection', () => {
  test('holds the German sentence, its translation, recording, word, meaning, kind and order, with drafts and versions', () => {
    expect(Examples.slug).toBe('examples')
    expect(Examples.versions).toMatchObject({ drafts: expect.anything() })
    expect(namedField('germanSentence')).toMatchObject({ required: true, type: 'textarea' })
    expect(namedField('english.translation')).toMatchObject({ type: 'textarea' })
    expect(namedField('recordingUrl')).toMatchObject({ type: 'text' })
    // A word or a grammar topic (#31): see examples-grammar-collection.test.ts.
    expect(namedField('word')).toMatchObject({ relationTo: 'words', type: 'relationship' })
    expect(namedField('meaningId')).toMatchObject({ type: 'text' })
    expect(namedField('kind')).toMatchObject({ required: true, type: 'select' })
    expect(
      (namedField('kind') as { options: { value: string }[] }).options.map((option) => option.value),
    ).toEqual(['learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence'])
    expect(namedField('order')).toMatchObject({ type: 'number' })
    expect(namedField('news.articleUrl')).toMatchObject({ type: 'text' })
    expect(namedField('news.date')).toMatchObject({ type: 'date' })
  })

  test('shows the i+1 scores and the import key read-only: only the Wörter import writes them', async () => {
    for (const path of ['scores.otherWordsMaxBatch', 'scores.unknownWords', 'importKey']) {
      const field = namedField(path)
      if (!('access' in field) || !('admin' in field)) throw new Error(`Unexpected ${path}`)
      expect(field.admin?.readOnly).toBe(true)
      for (const role of ['admin', 'editor'] as const) {
        expect(await field.access?.create?.(accessArgs(user(role)))).toBe(false)
        expect(await field.access?.update?.(accessArgs(user(role)))).toBe(false)
      }
    }
    expect(namedField('importKey')).toMatchObject({ index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping and an archive instead of deletion", () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      expect(namedField(name)).toMatchObject({ name })
    }
    expect(namedField('lifecycleStatus')).toMatchObject({ defaultValue: 'active', type: 'select' })
  })

  test('anyone reads active published examples; editors write drafts; only admins delete', async () => {
    expect(await Examples.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await Examples.access?.read?.(accessArgs(user('editor')))).toBe(true)
    expect(await Examples.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await Examples.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(await Examples.access?.delete?.(accessArgs(user('admin')))).toBe(true)
    expect(Examples.hooks?.beforeOperation).toContain(enforceEditorDrafts)
  })

  test('the admin list filters by word, kind and recording', () => {
    for (const path of ['word', 'kind', 'hasRecording']) {
      expect(namedField(path)).toMatchObject({ index: true })
      expect((namedField(path) as { admin?: { disableListFilter?: boolean } }).admin?.disableListFilter).not.toBe(
        true,
      )
    }
    expect(namedField('hasRecording')).toMatchObject({ admin: { readOnly: true }, type: 'checkbox' })
    expect(Examples.admin?.defaultColumns).toEqual(
      expect.arrayContaining(['germanSentence', 'word', 'kind', 'hasRecording']),
    )
  })

  test('has recording follows the recording link on every save', async () => {
    expect((await save({ recordingUrl: 'https://tatoeba.org/audio/download/1' }, undefined)).hasRecording).toBe(true)
    expect((await save({ recordingUrl: '  ' })).hasRecording).toBe(false)
    expect((await save({ recordingUrl: null })).hasRecording).toBe(false)
    // A partial save keeps the stored link.
    expect((await save({ order: 3 })).hasRecording).toBe(true)
  })

  test('a save that changes an imported field marks the example edited', async () => {
    expect((await save({ _status: 'published', english: { translation: "I'm not going." } })).edited).toBe(false)
    expect((await save({ _status: 'published', english: { translation: 'I am not going.' } })).edited).toBe(true)
    expect((await save({ _status: 'published', meaningId: 'ffffffffffffffff' })).edited).toBe(true)
  })
})

describe('the meaning picker', () => {
  function meaningValidate() {
    const validate = (namedField('meaningId') as { validate?: (value: unknown, options: unknown) => unknown })
      .validate
    if (!validate) throw new Error('meaningId has no validation')
    return validate
  }

  function options(word: unknown, context: Record<string, unknown> = {}) {
    const findByID = vi.fn(async () => ({
      id: 34,
      meanings: [
        { definitionGerman: 'sich zu Fuß fortbewegen', meaningId: 'a1b2c3d4e5f60718' },
        { definitionGerman: 'funktionieren', meaningId: '0f1e2d3c4b5a6978' },
      ],
    }))
    return {
      findByID,
      options: { data: { word }, req: { context, payload: { findByID } }, siblingData: { word } },
    }
  }

  test("is a select of the word's meanings in the admin", () => {
    expect(namedField('meaningId')).toMatchObject({
      admin: { components: { Field: '/src/components/admin/examples/meaning-picker#MeaningPicker' } },
    })
  })

  test("accepts one of the word's meaning ids, or none", async () => {
    expect(await meaningValidate()('0f1e2d3c4b5a6978', options(34).options)).toBe(true)
    expect(await meaningValidate()(null, options(34).options)).toBe(true)
    expect(await meaningValidate()('', options({ id: 34 }).options)).toBe(true)
  })

  test("rejects a meaning id the word doesn't have", async () => {
    expect(await meaningValidate()('ffffffffffffffff', options(34).options)).toBe(
      'Pick one of the meanings of the example’s word.',
    )
  })

  test('the Wörter import is not checked: prepare derives the ids from the same senses', async () => {
    const { findByID, options: importOptions } = options(34, { [WORTER_IMPORT_CONTEXT]: true })
    expect(await meaningValidate()('ffffffffffffffff', importOptions)).toBe(true)
    expect(findByID).not.toHaveBeenCalled()
  })
})
