// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { WORTER_IMPORT_CONTEXT } from '@/lib/worter-import/context'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { WordReadingSentencesService } from './word-reading-sentences-service'

/**
 * The reading sentences a word page shows (#228), on a real Postgres. Runs
 * where a database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('reading sentences that contain a word (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let service: WordReadingSentencesService
  const words: Record<string, number> = {}

  async function word(lemma: string, data: Record<string, unknown> = {}) {
    const doc = await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        batch: 2,
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        lemma,
        rank: 120,
        slug: lemma.toLowerCase(),
        wordType: 'noun',
        ...data,
      },
      overrideAccess: true,
    } as never)
    words[lemma] = Number((doc as { id: number }).id)
  }

  /** A reading sentence whose token links name the listed words where they stand in it, as the import writes them. */
  async function reading(germanSentence: string, contains: string[], data: Record<string, unknown> = {}) {
    const tokenLinks = contains.map((lemma) => {
      const start = germanSentence.indexOf(lemma)
      return { end: start + lemma.length, start, word: words[lemma] }
    })
    await payload.create({
      collection: 'reading-pool',
      context: { [WORTER_IMPORT_CONTEXT]: true },
      data: {
        _status: 'published',
        batch: 3,
        english: { translation: `${germanSentence} (en)` },
        germanSentence,
        kind: 'learner-sentence',
        order: 1,
        tokenLinks,
        ...data,
      },
      overrideAccess: true,
    } as never)
  }

  const sentencesFor = async (
    slug: string,
    { hide = false, shown = [] }: { hide?: boolean; shown?: string[] } = {},
  ) =>
    (await service.forWord(slug, { hideVulgarAndOffensiveWords: hide, knownWords: null, shownSentences: shown })).map(
      (sentence) => sentence.germanSentence,
    )

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('wordreading228'))
    const { WordReadingSentencesService } = await import('./word-reading-sentences-service')
    const { PayloadWordReadingSentences } = await import('./word-reading-sentences-repository')
    service = new WordReadingSentencesService(new PayloadWordReadingSentences(async () => payload))

    await word('Haus')
    await word('Baum')

    await reading('Ein Haus im Norden.', ['Haus'], { batch: 7, order: 1 })
    await reading('Das Haus ist alt.', ['Haus'], { batch: 2, order: 9 })
    await reading('Mein Haus.', ['Haus'], { batch: 2, order: 4 })
    await reading('Ein Baum.', ['Baum'], { batch: 1 })
    await reading('Archiviert: Haus.', ['Haus'], { batch: 1, lifecycleStatus: 'archived' })
    await reading('Entwurf: Haus.', ['Haus'], { _status: 'draft', batch: 1 })

    await word('Hund')
    for (const [batch, sentence] of ['Hund eins.', 'Hund zwei.', 'Hund drei.', 'Hund vier.'].entries()) {
      await reading(sentence, ['Hund'], { batch: batch + 1 })
    }

    await word('Katze')
    await word('Mist', { usageLabels: ['vulgar'] })
    await word('Esel', {
      meanings: [{ english: 'donkey', meaningId: 'm1' }, { english: 'fool', meaningId: 'm2', usageLabels: ['offensive'] }],
    })
    await reading('Mist, die Katze.', ['Mist', 'Katze'], { batch: 1 })
    await reading('Die Katze, du Esel.', ['Katze', 'Esel'], { batch: 2 })
    for (const [batch, sentence] of ['Katze eins.', 'Katze zwei.', 'Katze drei.'].entries()) {
      await reading(sentence, ['Katze'], { batch: batch + 3 })
    }

    await word('Igel')
    const bangla = { bangla: { translation: 'একটি সজারু' } }
    await reading('Igel eins.', ['Igel'], { ...bangla, batch: 1, review: { banglaReviewed: true } })
    await reading('Igel zwei.', ['Igel'], { ...bangla, batch: 2 })
  }, 240_000)

  afterAll(async () => {
    await close?.()
  })

  test('lists the published, active sentences whose token links name the word, earliest batch first, then by order', async () => {
    await expect(sentencesFor('haus')).resolves.toEqual(['Mein Haus.', 'Das Haus ist alt.', 'Ein Haus im Norden.'])
  })
  test('shows three at most', async () => {
    await expect(sentencesFor('hund')).resolves.toEqual(['Hund eins.', 'Hund zwei.', 'Hund drei.'])
  })
  test('leaves out a sentence the examples already show, spacing aside, and still shows three', async () => {
    await expect(sentencesFor('hund', { shown: ['  Hund  eins. '] })).resolves.toEqual([
      'Hund zwei.',
      'Hund drei.',
      'Hund vier.',
    ])
  })
  test('with vulgar and offensive words hidden, leaves their sentences out and still shows three', async () => {
    await expect(sentencesFor('katze', { hide: true })).resolves.toEqual(['Katze eins.', 'Katze zwei.', 'Katze drei.'])
    await expect(sentencesFor('katze')).resolves.toEqual(['Mist, die Katze.', 'Die Katze, du Esel.', 'Katze eins.'])
  })
  test('carries reviewed Bangla only, and only for a reader who wants it (#43)', async () => {
    const translations = async (bangla: boolean) =>
      (await service.forWord('igel', { bangla, hideVulgarAndOffensiveWords: false, knownWords: null, shownSentences: [] })).map(
        (sentence) => sentence.banglaTranslation,
      )

    await expect(translations(true)).resolves.toEqual(['একটি সজারু', undefined])
    await expect(translations(false)).resolves.toEqual([undefined, undefined])
  })

  test('has the index on the token links that finds a word’s sentences', async () => {
    const db = (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: unknown[] }> } }).drizzle
    const { rows } = await db.execute(sql`SELECT indexname FROM pg_indexes WHERE indexname = 'reading_pool_token_links_gin'`)
    expect(rows).toHaveLength(1)
  })
})
