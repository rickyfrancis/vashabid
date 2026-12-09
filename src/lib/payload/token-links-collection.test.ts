import type { Field, PayloadRequest } from 'payload'
import { describe, expect, test } from 'vitest'

import { Examples } from '../../../collections/Examples'
import { Words } from '../../../collections/Words'
import { createInMemoryFind } from '@/features/search/test-support/in-memory-find'
import { withSearchIndex } from '@/features/search/word-search-index'
import { WORTER_IMPORT_CONTEXT } from '../worter-import/context'
import { importedExamples } from '../worter-import/examples'
import { importFingerprintOf } from '../worter-import/imported-collection'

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

function namedField(fields: Field[], path: string) {
  const field = fieldsOf(fields).find((entry) => entry.path === path)
  if (!field) throw new Error(`Missing field: ${path}`)
  return field
}

function accessArgs(role: 'admin' | 'editor') {
  return { req: { user: { accountStatus: 'active', collection: 'users', id: 7, role } } as PayloadRequest } as never
}

async function expectWrittenOnlyByTheImport(field: Field) {
  if (!('access' in field) || !('admin' in field)) throw new Error('Unexpected field')
  expect(field.admin?.readOnly).toBe(true)
  for (const role of ['admin', 'editor'] as const) {
    expect(await field.access?.create?.(accessArgs(role))).toBe(false)
    expect(await field.access?.update?.(accessArgs(role))).toBe(false)
  }
}

/** Stored, published words as the save hooks keep them (with their search index). */
function storedWord(id: number, word: Row): Row {
  return withSearchIndex({ _status: 'published', id, lifecycleStatus: 'active', ...word } as never) as Row
}

const words = [
  storedWord(3, { batch: 1, headword: 'ich', lemma: 'ich', rank: 3, wordType: 'pronoun' }),
  storedWord(34, {
    batch: 1,
    headword: 'gehen',
    lemma: 'gehen',
    rank: 34,
    verb: {
      conjugation: [
        { form: 'geht', person: 'third-singular', tense: 'present' },
        { form: 'ging', person: 'first-singular', tense: 'preterite' },
      ],
    },
    wordType: 'verb',
  }),
  storedWord(60, { batch: 1, headword: 'nach', lemma: 'nach', rank: 60, wordType: 'preposition' }),
  storedWord(120, {
    batch: 2,
    formsSeen: ['haus', 'hause', 'häuser'],
    headword: 'das Haus',
    lemma: 'Haus',
    rank: 120,
    wordType: 'noun',
  }),
  storedWord(4900, { batch: 50, headword: 'der Stift', lemma: 'Stift', rank: 4900, wordType: 'noun' }),
  storedWord(295, {
    batch: 3,
    headword: 'anfangen',
    lemma: 'anfangen',
    rank: 295,
    verb: { conjugation: [{ form: 'fängt an', person: 'third-singular', tense: 'present' }], separablePrefix: 'an' },
    wordType: 'verb',
  }),
  storedWord(1990, {
    batch: 20,
    headword: 'angehen',
    lemma: 'angehen',
    rank: 1990,
    verb: { conjugation: [{ form: 'geht an', person: 'third-singular', tense: 'present' }], separablePrefix: 'an' },
    wordType: 'verb',
  }),
  // An archived word and a never-published one: linked all the same, so the hide rule still reads their
  // labels; whether a token is a link on a page is the page's decision (SentenceWordRepository).
  { ...storedWord(9999, { batch: 9, headword: 'heim', lemma: 'heim', rank: 900, wordType: 'adverb' }), lifecycleStatus: 'archived' },
  {
    ...storedWord(7002, {
      batch: 80,
      headword: 'der Mist',
      lemma: 'Mist',
      meanings: [{ usageLabels: ['vulgar'] }],
      rank: 8000,
      wordType: 'noun',
    }),
    _status: 'draft',
  },
]

const imported: Row = {
  english: { translation: 'I went home.' },
  germanSentence: 'Ich ging nach Hause.',
  importKey: 'gehen|verb|learner-sentence|Ich ging nach Hause.',
  kind: 'learner-sentence',
  meaningId: null,
  news: { articleUrl: null, date: null },
  order: 0,
  recordingUrl: null,
  // Wörter's figures, kept by the import.
  scores: { otherWordsMaxBatch: 2, unknownWords: 0 },
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 4, word: 34 },
    { end: 13, start: 9, word: 60 },
    { end: 19, start: 14, word: 120 },
  ],
  word: 34,
}

const storedExample: Row = { ...imported, id: 1, ...importFingerprintOf(importedExamples, imported) }

type BeforeChange = NonNullable<NonNullable<typeof Examples.hooks>['beforeChange']>[number]

async function save(data: Row, originalDoc: Row | undefined = storedExample, context: Row = {}) {
  // The relink reads past the access, drafts included, as `payload.find` with `overrideAccess` does.
  const find = createInMemoryFind({ words: words as never[] }, { onlyPublished: false })
  const req = {
    context,
    payload: { find: (options: Row) => find(options.collection as 'words', options) },
  } as unknown as PayloadRequest
  let result = data
  for (const hook of (Examples.hooks?.beforeChange ?? []) as BeforeChange[]) {
    result = (await hook({
      collection: Examples,
      context,
      data: result,
      operation: originalDoc ? 'update' : 'create',
      originalDoc,
      req,
    } as unknown as Parameters<BeforeChange>[0])) as Row
  }
  return result
}

/** The saved token links as `text→word id`. */
function linked(saved: Row): string[] {
  const sentence = String(saved.germanSentence ?? storedExample.germanSentence)
  return (saved.tokenLinks as { end: number; start: number; word: null | number }[]).map(
    (token) => `${sentence.slice(token.start, token.end)}→${token.word ?? '?'}`,
  )
}

describe('token links in the admin', () => {
  test("a word's forms seen are a measured figure: read-only, written only by the Wörter import", async () => {
    const field = namedField(Words.fields, 'formsSeen')
    expect(field).toMatchObject({ type: 'json' })
    await expectWrittenOnlyByTheImport(field)
  })

  test("an example's token links are shown read-only: written by the import and by the relink on save", async () => {
    const field = namedField(Examples.fields, 'tokenLinks')
    expect(field).toMatchObject({ type: 'json' })
    await expectWrittenOnlyByTheImport(field)
  })

  test('editing the sentence relinks it from the stored words and rescores it on save', async () => {
    // heim is archived: still its word (Wörter's lists have it), not a link on a page.
    const saved = await save({ germanSentence: 'Ich ging heim, nach dem Stift.' })

    expect(linked(saved)).toEqual(['Ich→3', 'ging→34', 'heim→9999', 'nach→60', 'dem→?', 'Stift→4900'])
    expect(saved.scores).toEqual({ otherWordsMaxBatch: 50, unknownWords: 1 })
    expect(saved.edited).toBe(true)
  })

  test("a save that leaves the sentence and its word alone keeps the links and Wörter's scores", async () => {
    const saved = await save({ english: { translation: 'I walked home.' } })

    expect(saved.tokenLinks).toBeUndefined()
    expect(saved.scores).toBeUndefined()
  })

  test("moving an example to another word rescores it for that word", async () => {
    const saved = await save({ word: 120 })

    expect(linked(saved)).toEqual(['Ich→3', 'ging→34', 'nach→60', 'Hause→120'])
    expect(saved.scores).toEqual({ otherWordsMaxBatch: 1, unknownWords: 0 })
  })

  test('a new example written in Vashabid is linked and scored', async () => {
    const saved = await save({ germanSentence: 'Er geht nach Hause.', kind: 'learner-sentence', word: 34 }, undefined)

    expect(linked(saved)).toEqual(['Er→?', 'geht→34', 'nach→60', 'Hause→120'])
    expect(saved.scores).toEqual({ otherWordsMaxBatch: 2, unknownWords: 1 })
  })

  test("a particle after und is the second verb's: the relink doesn't join it to the first", async () => {
    const saved = await save({ germanSentence: 'Er geht und fängt an.' })

    expect(linked(saved)).toEqual(['Er→?', 'geht→34', 'und→?', 'fängt→295', 'an→295'])
    expect(saved.scores).toEqual({ otherWordsMaxBatch: 3, unknownWords: 2 })
  })

  test("a grammar topic's example (#31) has no own word: every linked word counts toward all the words' highest batch", async () => {
    const grammarExample: Row = {
      ...storedExample,
      grammarTopic: 7,
      grammarTopics: [7],
      importKey: 'perfekt-sein|Ich ging nach Hause.',
      // Wörter's figures for a grammar example: all the words' highest batch, nothing else.
      scores: { allWordsMaxBatch: 2, otherWordsMaxBatch: null, unknownWords: null },
      word: null,
    }

    const saved = await save({ germanSentence: 'Ich ging heim, nach dem Stift.' }, grammarExample)

    expect(linked(saved)).toEqual(['Ich→3', 'ging→34', 'heim→9999', 'nach→60', 'dem→?', 'Stift→4900'])
    expect(saved.scores).toEqual({ allWordsMaxBatch: 50, otherWordsMaxBatch: null, unknownWords: 1 })
  })

  test('archived and unpublished words keep their links on a relink: a punctuation edit does not unhide a vulgar sentence', async () => {
    const vulgar: Row = {
      ...storedExample,
      germanSentence: 'Mist, ich ging heim.',
      tokenLinks: [
        { end: 4, start: 0, word: 7002 },
        { end: 9, start: 6, word: 3 },
        { end: 14, start: 10, word: 34 },
        { end: 19, start: 15, word: 9999 },
      ],
    }

    const saved = await save({ germanSentence: 'Mist! Ich ging heim.' }, vulgar)

    expect(linked(saved)).toEqual(['Mist→7002', 'Ich→3', 'ging→34', 'heim→9999'])
  })

  test("the Wörter import's own links and scores are kept as it writes them", async () => {
    const data = { ...imported, germanSentence: 'Ich ging.', tokenLinks: [], scores: { otherWordsMaxBatch: 7, unknownWords: 7 } }
    const saved = await save(data, storedExample, { [WORTER_IMPORT_CONTEXT]: true })

    expect(saved.tokenLinks).toEqual([])
    expect(saved.scores).toEqual({ otherWordsMaxBatch: 7, unknownWords: 7 })
  })
})
