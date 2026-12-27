// @vitest-environment node
import type { CollectionSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'

import type { PreparedExample } from './examples'
import { loadBundle } from './load'
import type { PreparedPhrase } from './phrases'
import type { PreparedReadingSentence } from './reading-pool'
import { preparedBundle } from './test-support/prepared-bundle'
import { realPayload } from './test-support/real-payload'
import type { PreparedWord } from './bundle'
import { noWordMeasures } from './word-measures'

/**
 * Bangla is Vashabid's own content (#43): a Wörter import keeps it, and a
 * changed German or English leaves it outdated and visible. Runs where a
 * database server is configured.
 */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>

const word = (englishTerms: string[]): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms,
  gender: 'das',
  headword: 'das Brot',
  importKey: 'Brot|noun',
  lemma: 'Brot',
  measures: noWordMeasures,
  rank: 80,
  slug: 'das-brot',
  usageLabels: [],
  wordType: 'noun',
})

const example = (englishTranslation: string): PreparedExample => ({
  englishTranslation,
  germanSentence: 'Da ist Brot.',
  importKey: 'Brot|noun|learner-sentence|Da ist Brot.',
  kind: 'learner-sentence',
  meaningId: null,
  newsArticleUrl: null,
  newsDate: null,
  order: 0,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  unknownWords: 0,
  word: 'Brot|noun',
})

const reading = (englishTranslation: string): PreparedReadingSentence => ({
  allWordsMaxBatch: 1,
  batch: 1,
  englishTranslation,
  germanSentence: 'Hier ist Brot.',
  importKey: '7',
  kind: 'learner-sentence',
  newWords: 1,
  order: 0,
  recordingUrl: null,
  unknownWords: 0,
})

const phrase = (english: string): PreparedPhrase => ({
  englishTerms: [english],
  example: null,
  germanNote: null,
  importKey: 'guten Appetit',
  measures: { leipzigFrequency: 1, leipzigUnit: 'guten appetit', match: 'sequence', sort: 1, tatoebaCount: 1 },
  phrase: 'guten Appetit',
  slug: 'guten-appetit',
  type: 'greeting',
  types: ['greeting'],
  usageLabels: [],
  variants: [],
  words: [],
})

const collections = (english: string) => ({
  examples: [example(`${english}.`)],
  phrases: [phrase(english)],
  'reading-pool': [reading(`${english}.`)],
  words: [word([english])],
})
const bundle = (english: string) => preparedBundle(collections(english))

const imported: [CollectionSlug, Data][] = [
  ['words', { bangla: { meanings: [{ meaning: 'রুটি' }] } }],
  ['examples', { bangla: { translation: 'রুটি আছে' } }],
  ['reading-pool', { bangla: { translation: 'এখানে রুটি' } }],
  ['phrases', { bangla: { meaning: 'খান' } }],
]

describe.skipIf(!url)('Bangla through a Wörter re-import (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let admin: never
  const ids = new Map<CollectionSlug, number>()

  const read = async (collection: CollectionSlug) =>
    (await payload.findByID({ collection, depth: 0, id: ids.get(collection)!, overrideAccess: true })) as unknown as Data & {
      review: Data
    }
  const seen = async (collection: CollectionSlug) =>
    (await payload.findByID({ collection, depth: 0, id: ids.get(collection)!, overrideAccess: false })) as unknown as Data

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('bangla_import'))
    const password = 'a-long-enough-password'
    await payload.create({
      collection: 'users',
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { accountStatus: 'active', displayName: 'Admin', email: 'admin@example.com', password, role: 'admin', supportMode: 'en', uiLocale: 'en', startPage: 'home' },
      overrideAccess: true,
    })
    const { user } = await payload.login({ collection: 'users', data: { email: 'admin@example.com', password } })
    admin = { ...user, collection: 'users' } as never

    await loadBundle(payload, bundle('bread'))
    for (const [collection, data] of imported) {
      const { docs } = await payload.find({ collection, depth: 0, overrideAccess: true })
      expect(docs).toHaveLength(1)
      ids.set(collection, docs[0].id as number)
      await payload.update({
        collection,
        data: { ...data, review: { banglaReviewed: true } } as never,
        id: docs[0].id,
        overrideAccess: false,
        user: admin,
      })
    }
  }, 240_000)

  afterAll(async () => {
    await close?.()
  })

  test('entering Bangla makes no imported document an edited one, and a later import keeps it', async () => {
    for (const [collection] of imported) expect((await read(collection)).edited, collection).toBe(false)

    await loadBundle(payload, bundle('bread'))

    for (const [collection, data] of imported) {
      const doc = await read(collection)
      expect(doc, collection).toMatchObject({ ...data, edited: false, openImportConflict: false })
      expect(doc.review.banglaStatus, collection).toBe('reviewed')
    }
  })

  test('an import that changes the English leaves the reviewed Bangla outdated and visible', async () => {
    await loadBundle(payload, bundle('loaf'))

    for (const [collection, data] of imported) {
      const doc = await read(collection)
      expect(doc.review, collection).toMatchObject({ banglaReviewed: true, banglaStatus: 'outdated' })
      expect(doc.edited, collection).toBe(false)
      expect(await seen(collection), collection).toMatchObject(data)
    }
    expect((await read('words')).english).toMatchObject({ meanings: [{ meaning: 'loaf' }] })
  })

  // The lists' batch and rank are read through the word. Over 133,000 examples
  // that read on every write would double a first import.
  test.each([
    ['creating', 'loaf'],
    ['updating', 'bun'],
  ])('%s an example on import does not read its word back for the batch and rank columns', async (_, english) => {
    const second = { ...example('Bread is good.'), germanSentence: 'Brot ist gut.', importKey: 'Brot|noun|learner-sentence|Brot ist gut.', order: 1 }
    const found = vi.spyOn(payload, 'find')
    await loadBundle(payload, preparedBundle({ ...collections('loaf'), examples: [example(`${english}.`), second] }))
    const throughWord = found.mock.calls.filter(([args]) => {
      const select = (args as { select?: Data }).select
      return args.collection === 'words' && Boolean(select?.batch || select?.rank)
    })
    found.mockRestore()

    expect(throughWord).toEqual([])
    const { totalDocs } = await payload.count({ collection: 'examples', overrideAccess: true })
    expect(totalDocs).toBe(2)
  })
})
