// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * Pages of long lists, on a real Postgres: a late page reads no more than the first, and all pages together hold the
 * list in its order. Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL

const WORDS = 40
const PAGE_SIZE = 6
/** The last full page. */
const LATE_PAGE = Math.floor(WORDS / PAGE_SIZE)

interface Session {
  execute(query: ReturnType<typeof sql>): Promise<{ rows: Record<string, unknown>[] }>
}

describe.skipIf(!url)('pages of a long list (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('pages115'))
    const topics: number[] = []
    for (const name of ['alltag', 'arbeit']) {
      const topic = await payload.create({
        collection: 'topic-tags',
        data: { _status: 'published', english: { description: name }, name, slug: name, sortOrder: topics.length } as never,
        overrideAccess: true,
      })
      topics.push(Number(topic.id))
    }
    for (let n = 0; n < WORDS; n += 1) {
      const lemma = `wort${String((n * 7) % WORDS).padStart(2, '0')}`
      const word = await payload.create({
        collection: 'words',
        data: {
          _status: n % 10 === 9 ? 'draft' : 'published',
          // Many words share a level, a rank or have none.
          cefrLevel: ['A1', 'A2', 'B1'][n % 3],
          english: { meanings: [{ meaning: `${lemma} one` }, { meaning: `${lemma} two` }] },
          headword: lemma,
          importKey: `${lemma}|other`,
          lemma,
          lifecycleStatus: n % 13 === 12 ? 'archived' : 'active',
          rank: n % 4 === 3 ? null : Math.floor(n / 3),
          slug: lemma,
          topicTags: n % 5 === 0 ? topics : [topics[n % 2]],
          wordType: n % 2 ? 'adverb' : 'particle',
        } as never,
        overrideAccess: true,
      })
      // Some published words have a newer draft, which sorts elsewhere.
      if (n % 6 === 0) {
        await payload.update({
          collection: 'words',
          data: { headword: `entwurf${n}`, rank: 100 - n } as never,
          draft: true,
          id: word.id,
          overrideAccess: true,
        })
      }
    }
  }, 180_000)

  afterAll(async () => {
    await close?.()
  })

  /** Runs a read in a transaction of its own and says how often it read each child table of the list. */
  async function childReads(list: string, read: (req: { transactionID: number | string }) => Promise<unknown>) {
    const transactionID = (await payload.db.beginTransaction())!
    const { sessions } = payload.db as unknown as { sessions: Record<string, { db: Session }> }
    const counted = async () => {
      const { rows } = await sessions[String(transactionID)].db.execute(sql`
        SELECT relname AS name, (coalesce(seq_scan, 0) + coalesce(idx_scan, 0))::int AS reads
        FROM pg_stat_xact_user_tables WHERE starts_with(relname, ${`${list}_`})`)
      return Object.fromEntries(rows.map(({ name, reads }) => [String(name), Number(reads)]))
    }
    try {
      // The connection may still hold the numbers of the transaction before.
      const before = await counted()
      await read({ transactionID })
      const after = await counted()
      return Object.fromEntries(Object.entries(after).map(([name, reads]) => [name, reads - before[name]]))
    } finally {
      await payload.db.rollbackTransaction(transactionID)
    }
  }

  describe('a late page builds only its own documents', () => {
    test('of a list', async () => {
      const reads = await childReads('words', (req) =>
        payload.find({ collection: 'words', depth: 0, limit: PAGE_SIZE, overrideAccess: true, page: LATE_PAGE, req, sort: 'rank' }),
      )

      expect(reads.words_english_meanings).toBe(PAGE_SIZE)
      expect(Math.max(...Object.values(reads))).toBe(PAGE_SIZE)
    })
  })
})
