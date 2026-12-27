// @vitest-environment node
import type { CollectionSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { richTextParagraphs } from '@/lib/payload/fields/rich-text'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PayloadShadowedSentences, PayloadShadowingSentences } from './repository'

/**
 * What shadowing (#87) reads and writes, on a real Postgres. Runs where a
 * database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('shadowing (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let sentences: PayloadShadowingSentences
  let shadowedBy: (learner: TestAccount) => PayloadShadowedSentences
  let anna: TestAccount
  let ben: TestAccount
  const id: Record<string, number> = {}

  async function make(name: string, collection: CollectionSlug, data: Record<string, unknown>) {
    const doc = await payload.create({ collection, data: { _status: 'published', ...data }, overrideAccess: true } as never)
    id[name] = Number((doc as { id: number }).id)
  }

  const word = (lemma: string, data: Record<string, unknown> = {}) =>
    make(lemma, 'words', {
      batch: 2,
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: lemma }] },
      headword: lemma,
      lemma,
      rank: 120,
      slug: lemma.toLowerCase(),
      wordType: 'noun',
      ...data,
    })

  const RECORDING = {
    recordingAttributionUrl: 'https://tatoeba.org/user/profile/wolf',
    recordingLicense: 'CC BY-NC 4.0',
    recordingSpeaker: 'wolf',
    recordingUrl: 'https://tatoeba.org/audio/download/1',
  }
  const example = (name: string, data: Record<string, unknown>) =>
    make(name, 'examples', { english: { translation: `${name} (en)` }, germanSentence: `${name}.`, kind: 'learner-sentence', order: 1, ...RECORDING, ...data })
  const reading = (name: string, data: Record<string, unknown> = {}) =>
    make(name, 'reading-pool', { batch: 3, english: { translation: `${name} (en)` }, germanSentence: `${name}.`, kind: 'learner-sentence', order: 4, ...RECORDING, ...data })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('shadowing87'))
    const repository = await import('./repository')
    sentences = new repository.PayloadShadowingSentences(async () => payload)
    shadowedBy = (learner) => new repository.PayloadShadowedSentences(learner, async () => payload)
    anna = await createAccount(payload, 'Anna')
    ben = await createAccount(payload, 'Ben')

    await word('Haus')
    await word('Alt', { lifecycleStatus: 'archived' })
    await word('Mist', { usageLabels: ['vulgar'] })
    await word('Esel', {
      meanings: [{ english: 'donkey', meaningId: 'm1' }, { english: 'fool', meaningId: 'm2', usageLabels: ['offensive'] }],
    })
    const topic = { cefrLevel: 'A2', english: { explanations: [{ explanation: richTextParagraphs('The dative.') }] }, summary: 'The dative.' }
    await make('Dativ', 'grammar-topics', { ...topic, englishTitle: 'Dative', name: 'Dativ', slug: 'dativ' })
    await make('Entwurf', 'grammar-topics', { ...topic, _status: 'draft', englishTitle: 'Draft', name: 'Entwurf', slug: 'entwurf' })

    await example('Wortsatz', { word: id.Haus })
    await example('Themensatz', { grammarTopic: id.Dativ, order: 2 })
    await reading('Lesesatz', { germanSentence: 'Ein Haus.' })
    // None of these can be in a session.
    await example('Ohne Aufnahme', { recordingUrl: null, word: id.Haus })
    await example('Archiviert', { lifecycleStatus: 'archived', word: id.Haus })
    await example('Unveröffentlicht', { _status: 'draft', word: id.Haus })
    await example('Archiviertes Wort', { word: id.Alt })
    await example('Unfertiges Thema', { grammarTopic: id.Entwurf })
    await reading('Lesen ohne Aufnahme', { recordingUrl: null })
    await reading('Lesen mit leerer Aufnahme', { recordingUrl: '  ' })
    await reading('Lesen archiviert', { lifecycleStatus: 'archived' })
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('chooses among the published, active sentences with a recording, of words, grammar topics and reading', async () => {
    // The token links (#24) are made when a sentence is saved.
    const unlinked = (start: number, end: number) => ({ end, start, word: null })
    const found = await sentences.findRecorded()
    expect(found.sort((a, b) => a.germanSentence.localeCompare(b.germanSentence))).toEqual([
      { batch: 3, germanSentence: 'Ein Haus.', id: id.Lesesatz, order: 4, ownWord: null, rank: null, source: 'reading', tokens: [unlinked(0, 3), { ...unlinked(4, 8), word: id.Haus }] },
      { batch: null, germanSentence: 'Themensatz.', id: id.Themensatz, order: 2, ownWord: null, rank: null, source: 'example', tokens: [unlinked(0, 10)] },
      {
        batch: 2,
        germanSentence: 'Wortsatz.',
        id: id.Wortsatz,
        order: 1,
        ownWord: id.Haus,
        rank: 120,
        source: 'example',
        tokens: [unlinked(0, 8)],
      },
    ])
  })

  test('knows the words that are hidden, by their own label or a meaning\'s', async () => {
    expect([...(await sentences.findHiddenWords())].sort()).toEqual([id.Mist, id.Esel].sort())
  })

  test('reads what the page needs, with the credit, and only of sentences a session can have', async () => {
    const every = ['Wortsatz', 'Ohne Aufnahme', 'Archiviert', 'Unveröffentlicht', 'Archiviertes Wort', 'Unfertiges Thema'] as const
    const readings = ['Lesesatz', 'Lesen ohne Aufnahme', 'Lesen mit leerer Aufnahme', 'Lesen archiviert'] as const
    const found = await sentences.findByRefs([
      ...every.map((name) => `example-${id[name]}` as const),
      ...readings.map((name) => `reading-${id[name]}` as const),
    ])
    expect(found.map(({ germanSentence }) => germanSentence).sort()).toEqual(['Ein Haus.', 'Wortsatz.'])
    expect(found.find(({ germanSentence }) => germanSentence === 'Wortsatz.')).toEqual({
      germanSentence: 'Wortsatz.',
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'wolf',
        speakerUrl: 'https://tatoeba.org/user/profile/wolf',
      },
      recordingUrl: 'https://tatoeba.org/audio/download/1',
      ref: `example-${id.Wortsatz}`,
      translation: { bangla: null, english: 'Wortsatz (en)' },
    })
    expect(await sentences.findByRefs([])).toEqual([])
  })

  test('has a sentence’s Bangla once it is reviewed (#43)', async () => {
    const bangla = { translation: 'বই আছে' }
    await example('Geprüft', { bangla, review: { banglaReviewed: true }, word: id.Haus })
    await reading('Ungeprüft', { bangla })

    const found = await sentences.findByRefs([`example-${id['Geprüft']}`, `reading-${id['Ungeprüft']}`])

    expect(found.map(({ translation }) => translation.bangla)).toEqual(['বই আছে', null])
  })

  test('two requests at once make one record; a rating stays until another replaces it', async () => {
    const own = shadowedBy(anna)
    const today = { day: '2026-12-17', sentence: 'Wortsatz.' }
    await Promise.all(Array.from({ length: 8 }, () => own.save(anna.id, today, null)))
    await own.save(anna.id, today, 'hard')
    await own.save(anna.id, today, null)
    await own.save(anna.id, { ...today, day: '2026-12-15' }, 'easy')
    await shadowedBy(ben).save(ben.id, { ...today, day: '2026-12-18' }, null)

    const { docs } = await payload.find({
      collection: 'shadowed-sentences',
      depth: 0,
      overrideAccess: false,
      sort: 'day',
      user: { ...anna, accountStatus: 'active', collection: 'users', role: 'learner' } as never,
    })
    expect(docs.map(({ day, learner, rating, sentence }) => ({ day, learner, rating, sentence }))).toEqual([
      { day: '2026-12-15T00:00:00.000Z', learner: anna.id, rating: 'easy', sentence: 'Wortsatz.' },
      { day: '2026-12-17T00:00:00.000Z', learner: anna.id, rating: 'hard', sentence: 'Wortsatz.' },
    ])
    expect(await own.findLastDays(anna.id)).toEqual(new Map([['Wortsatz.', '2026-12-17']]))

    await own.save(anna.id, { ...today, sentence: 'Lesesatz.' }, null)
    expect(await own.findShadowedDays(anna.id, '2026-12-16')).toEqual([{ day: '2026-12-17', sentences: 2 }])
    expect(await own.findShadowedDays(anna.id, '2026-12-15')).toHaveLength(2)
  })

  test("a rating changes one existing record of the learner's, of its own day, and makes none", async () => {
    const own = shadowedBy(ben)
    const before = await own.save(ben.id, { day: '2026-11-17', sentence: 'Mitternacht.' }, null)
    expect(await own.save(ben.id, { day: '2026-11-17', sentence: 'Mitternacht.' }, null)).toBe(before)
    const after = await own.save(ben.id, { day: '2026-11-18', sentence: 'Mitternacht.' }, null)
    const ratings = async () => {
      const where = { sentence: { equals: 'Mitternacht.' } }
      const { docs } = await payload.find({ collection: 'shadowed-sentences', depth: 0, overrideAccess: true, sort: 'day', where })
      return docs.map(({ day, id, rating }) => [id, day.slice(0, 10), rating])
    }

    expect(await own.rate(ben.id, before, 'hard')).toBe(true)
    expect(await ratings()).toEqual([[before, '2026-11-17', 'hard'], [after, '2026-11-18', null]])
    expect(await own.rate(ben.id, after + 1000, 'easy')).toBe(false)
    expect(await shadowedBy(anna).rate(anna.id, after, 'easy')).toBe(false)
    expect(await ratings()).toEqual([[before, '2026-11-17', 'hard'], [after, '2026-11-18', null]])
  })

  test("never touches another learner's records", async () => {
    await expect(shadowedBy(anna).rate(ben.id, 1, 'easy')).rejects.toThrow(/another learner/)
    await expect(shadowedBy(anna).save(ben.id, { day: '2026-12-17', sentence: 'x' }, null)).rejects.toThrow(/another learner/)
    await expect(shadowedBy(anna).findLastDays(ben.id)).rejects.toThrow(/another learner/)
    await expect(shadowedBy(anna).findShadowedDays(ben.id, '2026-12-17')).rejects.toThrow(/another learner/)
  })
})
