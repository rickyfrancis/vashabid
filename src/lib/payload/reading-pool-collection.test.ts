import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { ReadingPool } from '../../../collections/ReadingPool'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import { createInMemoryFind } from '@/features/search/test-support/in-memory-find'
import { withSearchIndex } from '@/features/search/word-search-index'
import { WORTER_IMPORT_CONTEXT } from '../worter-import/context'
import { importFingerprintOf } from '../worter-import/imported-collection'
import { importedReadingPool } from '../worter-import/reading-pool'

type Row = Record<string, unknown>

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
  const field = fieldsOf(ReadingPool.fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function user(role: 'admin' | 'editor' | 'learner') {
  return { accountStatus: 'active', collection: 'users', id: 7, role }
}

function accessArgs(who: null | ReturnType<typeof user>) {
  return { req: { user: who } as PayloadRequest } as never
}

function storedWord(id: number, word: Row): Row {
  return withSearchIndex({ _status: 'published', id, lifecycleStatus: 'active', ...word } as never) as Row
}

/** Stored words, as the relink reads them through the search index. */
const words = [
  storedWord(3, { batch: 1, headword: 'ich', lemma: 'ich', rank: 3, wordType: 'pronoun' }),
  storedWord(40, { batch: 1, headword: 'mir', lemma: 'mir', rank: 40, wordType: 'pronoun' }),
  storedWord(150, { batch: 2, headword: 'das Buch', lemma: 'Buch', rank: 150, wordType: 'noun' }),
  storedWord(950, { batch: 10, formsSeen: ['schenkte'], headword: 'schenken', lemma: 'schenken', rank: 950, wordType: 'verb' }),
  storedWord(960, { batch: 10, formsSeen: ['tante'], headword: 'die Tante', lemma: 'Tante', rank: 960, wordType: 'noun' }),
]

const imported: Row = {
  batch: 10,
  english: { translation: 'I gave myself a book.' },
  germanSentence: 'Ich schenkte mir ein Buch.',
  importKey: '901',
  kind: 'learner-sentence',
  order: 0,
  recordingUrl: null,
  scores: { allWordsMaxBatch: 10, newWords: 1, unknownWords: 0 },
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 12, start: 4, word: 950 },
    { end: 16, start: 13, word: 40 },
    { end: 25, start: 21, word: 150 },
  ],
}

const storedSentence: Row = { ...imported, id: 1, ...importFingerprintOf(importedReadingPool, imported) }

type BeforeChange = NonNullable<NonNullable<typeof ReadingPool.hooks>['beforeChange']>[number]

async function save(data: Row, originalDoc: Row | undefined = storedSentence, context: Row = {}) {
  const find = createInMemoryFind({ words: words as never[] }, { onlyPublished: false })
  const req = {
    context,
    payload: { find: (options: Row) => find(options.collection as 'words', options) },
  } as unknown as PayloadRequest
  let result = data
  for (const hook of (ReadingPool.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection: ReadingPool,
      context,
      data: result,
      operation: originalDoc ? 'update' : 'create',
      originalDoc,
      req,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

function linked(saved: Row): string[] {
  const sentence = String(saved.germanSentence ?? storedSentence.germanSentence)
  return (saved.tokenLinks as { end: number; start: number; word: null | number }[]).map(
    (token) => `${sentence.slice(token.start, token.end)}→${token.word ?? '?'}`,
  )
}

describe('reading pool collection', () => {
  test('holds the batch, order, German sentence, translation, kind and recording, with drafts and versions', () => {
    expect(ReadingPool.slug).toBe('reading-pool')
    expect(ReadingPool.versions).toMatchObject({ drafts: expect.anything() })
    expect(namedField('germanSentence')).toMatchObject({ required: true, type: 'textarea' })
    expect(namedField('english.translation')).toMatchObject({ type: 'textarea' })
    expect(namedField('recordingUrl')).toMatchObject({ type: 'text' })
    expect(
      (namedField('kind') as { options: { value: string }[] }).options.map((option) => option.value),
    ).toEqual(['learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence'])
    expect(namedField('order')).toMatchObject({ type: 'number' })
  })

  test('batch → sentences is an indexed query', () => {
    expect(namedField('batch')).toMatchObject({ index: true, required: true, type: 'number' })
    expect(ReadingPool.indexes).toEqual(expect.arrayContaining([{ fields: ['batch', 'order'] }]))
  })

  test('shows the i+1 scores, the token links and the import key read-only: written by the import (and the relink)', async () => {
    for (const path of ['scores.allWordsMaxBatch', 'scores.newWords', 'scores.unknownWords', 'tokenLinks', 'importKey']) {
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

  test('anyone reads active published reading sentences; editors write drafts; only admins delete', async () => {
    expect(await ReadingPool.access?.read?.(accessArgs(null))).toEqual({
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    })
    expect(await ReadingPool.access?.update?.(accessArgs(user('editor')))).toBe(true)
    expect(await ReadingPool.access?.delete?.(accessArgs(user('editor')))).toBe(false)
    expect(await ReadingPool.access?.delete?.(accessArgs(user('admin')))).toBe(true)
    expect(ReadingPool.hooks?.beforeOperation).toContain(enforceEditorDrafts)
  })

  test('a translation edit marks the sentence edited and keeps its links and Wörter’s scores', async () => {
    const saved = await save({ english: { translation: 'I gave a book to myself.' } })

    expect(saved.edited).toBe(true)
    expect(saved.tokenLinks).toBeUndefined()
    expect(saved.scores).toBeUndefined()
  })

  test('editing the sentence relinks it from the stored words and rescores it, new words included', async () => {
    const saved = await save({ germanSentence: 'Meine Tante schenkte mir ein Buch.' })

    expect(linked(saved)).toEqual(['Meine→?', 'Tante→960', 'schenkte→950', 'mir→40', 'ein→?', 'Buch→150'])
    expect(saved.scores).toEqual({ allWordsMaxBatch: 10, newWords: 2, unknownWords: 2 })
    expect(saved.edited).toBe(true)
  })

  test('a new reading sentence written in Vashabid is linked and scored for its batch', async () => {
    const saved = await save({ batch: 2, germanSentence: 'Ich mir Buch.', kind: 'learner-sentence' }, undefined)

    expect(linked(saved)).toEqual(['Ich→3', 'mir→40', 'Buch→150'])
    expect(saved.scores).toEqual({ allWordsMaxBatch: 2, newWords: 1, unknownWords: 0 })
  })

  test('moving a sentence to another batch recounts its new words', async () => {
    const saved = await save({ batch: 2 })

    // Buch is batch 2's; ein is not a list word here.
    expect(saved.scores).toEqual({ allWordsMaxBatch: 10, newWords: 1, unknownWords: 1 })
  })

  test("the Wörter import's own links and scores are kept as it writes them", async () => {
    const data = { ...imported, germanSentence: 'Ich.', scores: { allWordsMaxBatch: 7, newWords: 7, unknownWords: 7 }, tokenLinks: [] }
    const saved = await save(data, storedSentence, { [WORTER_IMPORT_CONTEXT]: true })

    expect(saved.tokenLinks).toEqual([])
    expect(saved.scores).toEqual({ allWordsMaxBatch: 7, newWords: 7, unknownWords: 7 })
  })
})
