// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PlacementWord } from './placement-question'
import type { PlacementWordsPort } from './types'

/**
 * The placement test's words on a real Postgres: which words it may ask (#56).
 * Runs where a database server is configured (CI has one; locally
 * `.env.local`); the database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('the words of the placement test (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let words: PlacementWordsPort
  const id: Record<string, number> = {}

  async function word(
    lemma: string,
    place: { batch?: number; rank?: number },
    meanings: string[],
    data: Record<string, unknown> = {},
  ) {
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: meanings.map((meaning) => ({ meaning })) },
        headword: lemma,
        lemma,
        slug: lemma.toLowerCase(),
        wordType: 'verb',
        ...place,
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[lemma] = doc.id
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('placement56'))
    const { PayloadPlacementWords } = await import('./repository')
    words = new PayloadPlacementWords(async () => payload)

    await word('sein', { batch: 1, rank: 2 }, ['be', 'exist'])
    await word('sagen', { batch: 1, rank: 32 }, ['say', 'tell'], {
      meanings: [{ englishTerms: [{ term: 'say' }, { term: 'state' }] }, { englishTerms: [{ term: 'mean' }] }],
    })
    await word('Haus', { batch: 2, rank: 150 }, ['house'], { gender: 'das', headword: 'das Haus', wordType: 'noun' })
    await word('gehen', { batch: 2, rank: 160 }, ['go'])
    await word('kommen', { batch: 3, rank: 210 }, ['come'])
    await word('seinPronoun', { batch: 3, rank: 211 }, ['his', 'its'], {
      headword: 'sein',
      meanings: [{ englishTerms: [{ term: "one's" }] }],
      wordType: 'article-determiner',
    })
    // None of these is ever asked.
    await word('vulgär', { batch: 2, rank: 170 }, ['vulgar word'], { usageLabels: ['colloquial', 'vulgar'] })
    await word('beleidigend', { batch: 2, rank: 171 }, ['offensive in one meaning'], {
      meanings: [{ englishTerms: [{ term: 'fine' }] }, { usageLabels: ['offensive'] }],
    })
    await word('Hotel', { batch: 2, rank: 172 }, ['hotel'], { gender: 'das', headword: 'das Hotel', wordType: 'noun' })
    await word('archiviert', { batch: 2, rank: 173 }, ['archived'], { lifecycleStatus: 'archived' })
    await word('entworfen', { batch: 2, rank: 174 }, ['drafted'], { _status: 'draft' })
    await word('ohne', { batch: 2, rank: 175 }, ['without'])
    await word('handgemacht', {}, ['made by hand'])
    // The import publishes words without an English meaning; the CMS does not.
    const { sql } = await import('@payloadcms/db-postgres/drizzle')
    const db = (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<unknown> } }).drizzle
    await db.execute(sql`UPDATE "words_english_meanings" SET "meaning" = ' ' WHERE "_parent_id" = ${id.ohne}`)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const headwords = (found: PlacementWord[]) => found.map(({ headword }) => headword)

  test('counts every public word of a batch, and of those the ones it can ask', async () => {
    expect(await words.findBatches()).toEqual([
      { askable: 2, batch: 1, words: 2 },
      // Das Haus and gehen can be asked; the vulgar, the offensive, das Hotel and the one without English cannot.
      { askable: 2, batch: 2, words: 6 },
      { askable: 2, batch: 3, words: 2 },
    ])
  })

  test("a batch's words have all their English meanings, the first one first", async () => {
    const found = await words.findBatchWords(1)

    expect(headwords(found).sort()).toEqual(['sagen', 'sein'])
    const sagen = found.find(({ headword }) => headword === 'sagen')!
    expect(sagen).toMatchObject({ batch: 1, id: id.sagen, rank: 32, wordType: 'verb' })
    expect(sagen.meanings[0]).toBe('say')
    expect(new Set(sagen.meanings)).toEqual(new Set(['say', 'tell', 'state', 'mean']))
  })

  test('the meanings of another word written alike count too: the learner cannot tell which is meant', async () => {
    const [verb] = await words.findByIds([id.sein])
    const [determiner] = await words.findByIds([id.seinPronoun])

    expect(verb.meanings).toEqual(['be', 'exist', 'his', 'its', "one's"])
    expect(determiner.meanings[0]).toBe('his')
    expect(determiner.meanings).toContain('be')
  })

  test('never gives out a vulgar, offensive, archived or unpublished word, one without English, or one its spelling gives away', async () => {
    expect(headwords(await words.findBatchWords(2)).sort()).toEqual(['das Haus', 'gehen'])
    expect(headwords(await words.findByIds(Object.values(id))).sort()).toEqual([
      'das Haus',
      'gehen',
      'kommen',
      'sagen',
      'sein',
      'sein',
    ])
    expect(await words.findByIds([])).toEqual([])
  })

  test('finds the words nearest in rank, of the same part of speech or of any', async () => {
    const [gehen] = await words.findByIds([id.gehen])

    expect(headwords(await words.findNear(gehen, { limit: 2, sameType: true }))).toEqual(['kommen', 'sagen'])
    expect(headwords(await words.findNear(gehen, { limit: 2, sameType: false }))).toEqual(['das Haus', 'kommen'])
  })
})
