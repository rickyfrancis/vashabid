// @vitest-environment node
import { postgresAdapter } from '@payloadcms/db-postgres'
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload, Sort, TypedUser, Where } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

import { withPagesReadByID } from './paged-reads'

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

interface Pool {
  connect(): Promise<Pick<Pool, 'query'> & { release(): void }>
  query(query: string | { text: string }, values?: unknown[]): Promise<{ rows: Record<string, string>[] }>
}

describe.skipIf(!url)('pages of a long list (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let editor: TypedUser
  let topicID: number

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
    topicID = topics[0]
    const account = { email: 'editor@example.com', role: 'editor' }
    editor = (await payload.create({
      collection: 'users',
      // Without the seed's mark every new account is a learner.
      context: { [SEED_CONTEXT_FLAG]: true },
      data: { ...account, accountStatus: 'active', displayName: 'Editor', password: 'a-long-enough-password', supportMode: 'en', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as TypedUser
    editor.collection = 'users'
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
    // The newest has the lowest id, so an order by creation time is not one by id.
    const { drizzle } = payload.db as unknown as { drizzle: Session }
    for (const table of ['words', '_words_v']) {
      await drizzle.execute(sql`UPDATE ${sql.identifier(table)} SET created_at = now() - id * interval '1 minute'`)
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

    test('of a list with its drafts, as the admin shows it', async () => {
      const reads = await childReads('_words_v', (req) =>
        payload.find({ collection: 'words', depth: 0, draft: true, limit: PAGE_SIZE, overrideAccess: true, page: LATE_PAGE, req }),
      )

      expect(reads._words_v_version_english_meanings).toBe(PAGE_SIZE)
      expect(Math.max(...Object.values(reads))).toBe(PAGE_SIZE)
    })

    test('of the versions of a list', async () => {
      const reads = await childReads('_words_v', (req) =>
        payload.findVersions({ collection: 'words', depth: 0, limit: PAGE_SIZE, overrideAccess: true, page: LATE_PAGE, req }),
      )

      expect(reads._words_v_version_english_meanings).toBe(PAGE_SIZE)
      expect(Math.max(...Object.values(reads))).toBe(PAGE_SIZE)
    })
  })

  test.each([false, true])('the ids of the examples, the longest list, come from an index alone (drafts: %s)', async (draft) => {
    await payload.create({
      collection: 'examples',
      data: { germanSentence: 'Das ist ein Wort.' } as never,
      draft: true,
      overrideAccess: true,
    })
    const { pool } = payload.db as unknown as { pool: Pool }
    const sent = vi.spyOn(pool, 'query')
    await payload.find({ collection: 'examples', depth: 0, draft, limit: 1, overrideAccess: true, page: 2 })
    const queries = sent.mock.calls.map(([query, values]) => ({ text: (query as { text: string }).text, values }))
    const paged = queries.find(({ text }) => text.includes('offset'))!
    sent.mockRestore()

    const client = await pool.connect()
    try {
      // A short table is read whole, whatever its indexes.
      await client.query('SET enable_seqscan = off')
      const { rows } = await client.query(`EXPLAIN (COSTS OFF) ${paged.text}`, paged.values)
      const plan = rows.map((row) => row['QUERY PLAN']).join('\n')

      expect(plan).toContain(`Index Only Scan using ${draft ? '_examples_v' : 'examples'}_list_order_idx`)
      expect(plan).not.toContain('Sort')
    } finally {
      await client.query('RESET enable_seqscan')
      client.release()
    }
  })

  type Read = (page: number) => Promise<{ docs: unknown[]; totalPages: number }>

  /** Runs a read with the adapter's own methods, as Payload ships them. */
  async function plainly<Result>(read: () => Promise<Result>): Promise<Result> {
    const { find, findVersions, queryDrafts } = payload.db
    const shipped = postgresAdapter({ pool: {} }).init({ payload })
    Object.assign(payload.db, { find: shipped.find, findVersions: shipped.findVersions, queryDrafts: shipped.queryDrafts })
    try {
      return await read()
    } finally {
      Object.assign(payload.db, { find, findVersions, queryDrafts })
    }
  }

  /** Every page of a list and the one after its last, whole, next to what Payload's own read gives. */
  async function expectSamePages(read: Read) {
    const { totalPages } = await plainly(() => read(1))
    for (let page = 1; page <= totalPages + 1; page += 1) {
      expect(await read(page), `page ${page}`).toEqual(await plainly(() => read(page)))
    }
    return totalPages
  }

  const SIZE = 9

  const sorts: [string, Sort | undefined][] = [
    ['the default sort', undefined],
    ['slug', 'slug'],
    ['slug, descending', '-slug'],
    ['id', '-id'],
    ['the sort of the word list', ['rank', 'headword', 'slug']],
    ['empty ranks first', ['-rank', 'slug']],
    // Many words share a level; Payload then puts the newest first.
    ['a level many share', 'cefrLevel'],
    ['a level many share, oldest first', ['-cefrLevel', 'createdAt']],
    ['a list in a word', ['english.meanings.meaning', 'slug']],
    ['a list in a word, descending', '-english.meanings.meaning'],
    ['the topics', ['topicTags', 'slug']],
    ['the names of the topics', ['-topicTags.slug', 'slug']],
  ]
  const conditions: [string, () => undefined | Where][] = [
    ['every word', () => undefined],
    ['a level', () => ({ cefrLevel: { equals: 'A1' } })],
    ['the filters of the word list', () => {
      const filters: Where[] = [
        { lifecycleStatus: { equals: 'active' } },
        { wordType: { equals: 'particle' } },
        { topicTags: { equals: topicID } },
      ]
      return { and: filters }
    }],
    ['one of two', () => {
      const either: Where[] = [{ rank: { exists: false } }, { 'english.meanings.meaning': { like: 'wort1' } }]
      return { or: either }
    }],
    ['no word', () => ({ slug: { equals: 'none' } })],
  ]

  describe.each(sorts)('every page is the one Payload reads, by %s', (_, sort) => {
    test.each(conditions)('with %s', async (_, where) => {
      const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: false, sort, where: where() } as const

      await expectSamePages((page) => payload.find({ ...list, page }))
      await expectSamePages((page) => payload.find({ ...list, page, user: editor }))
      await expectSamePages((page) => payload.find({ ...list, draft: true, page, user: editor }))
    })
  })

  describe('every page is the one Payload reads', () => {
    test.each([undefined, '-updatedAt', ['version.rank', 'id'], ['-version.slug', 'id']] as (Sort | undefined)[])(
      'of the versions, by %j',
      async (sort) => {
        const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: false, sort, user: editor } as const

        await expectSamePages((page) => payload.findVersions({ ...list, page }))
        await expectSamePages((page) =>
          payload.findVersions({ ...list, page, where: { 'version.cefrLevel': { equals: 'A1' } } }),
        )
      },
    )

    test.each([
      { headword: true },
      { english: { meanings: true }, topicTags: true },
      { english: false, searchIndex: false },
    ] as Record<string, unknown>[])('with the fields %j', async (select) => {
      const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: true, select: select as never } as const

      await expectSamePages((page) => payload.find({ ...list, page }))
      await expectSamePages((page) => payload.find({ ...list, draft: true, page }))
    })

    test('with related documents, and without counting', async () => {
      const list = { collection: 'words', depth: 1, limit: SIZE, overrideAccess: true } as const

      await expectSamePages((page) => payload.find({ ...list, page }))
      for (const page of [1, 2, 3]) {
        const read = () => payload.find({ ...list, page, pagination: false })
        expect(await read()).toEqual(await plainly(read))
      }
    })

    test('in a transaction, with its changes', async () => {
      const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: true, sort: 'slug' } as const
      const slugs = async (req?: { transactionID: number | string }) => {
        const pages = await Promise.all([1, 2, 3, 4, 5].map((page) => payload.find({ ...list, page, req })))
        return pages.flatMap(({ docs }) => docs.map(({ slug }) => slug))
      }
      const before = await slugs()
      const transactionID = (await payload.db.beginTransaction())!
      const req = { transactionID }
      try {
        const { docs } = await payload.find({ ...list, page: 3, req })
        await payload.delete({ collection: 'words', id: docs[0].id, req })
        await payload.update({ collection: 'words', data: { rank: 999 }, id: docs[1].id, req })

        await expectSamePages((page) => payload.find({ ...list, page, req }))
        await expectSamePages((page) => payload.find({ ...list, draft: true, page, req }))
        expect(await slugs(req)).toEqual(before.filter((slug) => slug !== docs[0].slug))
        expect((await payload.find({ ...list, page: 3, req })).docs[0]).toMatchObject({ rank: 999, slug: docs[1].slug })
        expect(await slugs()).toEqual(before)
      } finally {
        await payload.db.rollbackTransaction(transactionID)
      }
    })
  })

  test('a word unpublished while a visitor’s page is read is not shown', async () => {
    const { drizzle, find } = payload.db as unknown as { drizzle: Session; find: Payload['db']['find'] }
    const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: false, page: 2, sort: 'slug' } as const
    const { docs } = await payload.find(list)
    const { id } = docs[0]
    const setStatus = (status: string) =>
      drizzle.execute(sql`UPDATE words SET _status = ${status}::enum_words_status WHERE id = ${id}`)

    // Payload's own read, after which the word is unpublished.
    const database = postgresAdapter({ pool: {} })
    const interrupted = withPagesReadByID({
      ...database,
      init: (args) => {
        const adapter = database.init(args)
        const read = adapter.find
        adapter.find = (async (query: never) => {
          const result = await read.call(payload.db as never, query)
          await setStatus('draft')
          return result
        }) as typeof read
        return adapter
      },
    }).init({ payload })
    try {
      Object.assign(payload.db, { find: interrupted.find })
      expect((await payload.find(list)).docs).toEqual(docs.slice(1))
    } finally {
      Object.assign(payload.db, { find })
      await setStatus('published')
    }
  })

  test('the lists under test are long, and differ for a visitor, an editor and with drafts', async () => {
    const list = { collection: 'words', depth: 0, limit: SIZE, overrideAccess: false, page: 2, sort: 'rank' } as const
    const visitor = await payload.find(list)
    const all = await payload.find({ ...list, user: editor })
    const drafts = await payload.find({ ...list, draft: true, user: editor })

    expect(visitor.totalPages).toBeGreaterThan(2)
    expect(all.totalDocs).toBeGreaterThan(visitor.totalDocs)
    expect(drafts.docs).not.toEqual(all.docs)
  })

  describe('documents the sort and their creation time leave undecided', () => {
    /** As an import that gives every document the same time. */
    const sameTime = new Date('2026-01-01T00:00:00.000Z').toISOString()

    beforeAll(async () => {
      const { drizzle } = payload.db as unknown as { drizzle: Session }
      await drizzle.execute(sql`UPDATE words SET created_at = ${sameTime}`)
      await drizzle.execute(sql`UPDATE _words_v SET created_at = ${sameTime}, version_created_at = ${sameTime}`)
    })

    const list = { collection: 'words', depth: 0, limit: 4, overrideAccess: true } as const
    const lists: [string, (sort: string, page: number) => ReturnType<Read>][] = [
      ['a list', (sort, page) => payload.find({ ...list, page, sort })],
      ['a list with its drafts', (sort, page) => payload.find({ ...list, draft: true, page, sort })],
      ['the versions', (sort, page) => payload.findVersions({ ...list, page, sort: `version.${sort}` })],
    ]

    describe.each(lists)('%s', (_, read) => {
      test.each(['cefrLevel', 'wordType', 'lifecycleStatus', 'rank'])('by %s: each is on one page', async (sort) => {
        const ids: unknown[] = []
        let totalDocs = 0
        for (let page = 1, last = 1; page <= last; page += 1) {
          const { docs, totalPages, ...rest } = await read(sort, page)
          ids.push(...(docs as { id: unknown }[]).map(({ id }) => id))
          last = totalPages
          totalDocs = (rest as { totalDocs: number }).totalDocs
        }

        expect(ids.length).toBe(totalDocs)
        expect(new Set(ids).size).toBe(totalDocs)
      })
    })
  })
})
