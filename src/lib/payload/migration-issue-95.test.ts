// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 95's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration in order, each in its own transaction, then this one's down
 * and up again with adjective cards and their answers in the tables. Runs where a database
 * server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_95_adjective_cards'))

describe.skipIf(!url)('issue 95 migration: adjective cards (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows

  const cards = () => rows(sql`SELECT "id", "card_type", "word_id", "pattern", "noun_id" FROM "review_cards" ORDER BY "id"`)
  const logs = () => rows(sql`SELECT "id", "card_id", "word_id", "pattern", "noun_id" FROM "review_logs" ORDER BY "id"`)
  /** Every check, column and index of the two tables. */
  const shape = async () => ({
    checks: await rows(sql`
      SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid IN ('review_cards'::regclass, 'review_logs'::regclass) ORDER BY conname`),
    columns: await rows(sql`
      SELECT table_name, column_name, is_nullable FROM information_schema.columns
      WHERE table_name IN ('review_cards', 'review_logs') ORDER BY table_name, column_name`),
    indexes: await rows(sql`SELECT indexdef FROM pg_indexes WHERE tablename IN ('review_cards', 'review_logs') ORDER BY indexname`),
  })

  interface Asks {
    adjective?: number
    noun?: number
    pattern?: string
    word?: number
  }
  /** Written without the adjective's column where there is none, as the app before this migration does. */
  const named = ({ adjective, noun, pattern, word }: Asks) => ({
    columns: sql.raw(`"word_id", "noun_id", "pattern"${adjective === undefined ? '' : ', "adjective_id"'}`),
    values: sql`${word ?? null}::integer, ${noun ?? null}::integer, ${pattern ?? null}${adjective === undefined ? sql`` : sql`, ${adjective}::integer`}`,
  })
  async function addCard(asks: Asks): Promise<number> {
    const { columns, values } = named(asks)
    const [{ id }] = (await rows(sql`
      INSERT INTO "review_cards" (${columns}, "learner_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (${values}, 1, ${asks.pattern ? 'pattern' : 'meaning'}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0) RETURNING "id"`)) as { id: number }[]
    return id
  }
  async function addLog(card: number, asks: Asks, number = 1) {
    const { columns, values } = named(asks)
    await db.execute(sql`
      INSERT INTO "review_logs" (${columns}, "learner_id", "card_id", "rating", "reviewed_at", "review_number",
        "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
        "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
      VALUES (${values}, 1, ${card}, 'again', now(), ${number}, now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'learning', 0, 0, 0, 0, 1, 0, 0)`)
  }

  const article = { noun: 2, pattern: 'article:dative:definite:feminine' }
  const adjective = { adjective: 3, noun: 2, pattern: 'adjective:mixed:dative:feminine' }
  let before: Record<'cards' | 'logs' | 'shape', unknown>

  beforeAll(async () => {
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration95_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    db = drizzle({ connection: { connectionString: parsed.toString(), max: 1 } })
    close = async () => {
      await db.$client.end()
      // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    expect(at).toBeGreaterThan(0)
    for (let index = 0; index < at; index++) await run(index, 'up')
    await db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (1, 'a@example.com', 'A', 'learner', 'active')`)
    for (const id of [1, 2, 3]) {
      await db.execute(sql`INSERT INTO "words" ("id", "headword", "lemma", "slug") VALUES (${id}, ${`w${id}`}, ${`w${id}`}, ${`w${id}`})`)
    }
    // What a learner has before this migration: a word's card and an article pattern's, each answered.
    for (const asks of [{ word: 1 }, article]) await addLog(await addCard(asks), asks)
    before = { cards: await cards(), logs: await logs(), shape: await shape() }
    await run(at, 'up')
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up: keeps every card and answer, and takes an adjective exactly where its ending is asked', async () => {
    expect({ cards: await cards(), logs: await logs() }).toEqual({ cards: before.cards, logs: before.logs })

    const card = await addCard(adjective)
    await addLog(card, adjective)

    const without = { noun: adjective.noun, pattern: adjective.pattern }
    const other = { pattern: 'adjective:weak:dative:feminine' }
    await expect(addCard({ ...without, ...other })).rejects.toThrow()
    await expect(addCard({ ...article, adjective: 3, pattern: 'article:dative:definite:neuter' })).rejects.toThrow()
    await expect(addCard({ adjective: 3, word: 2 })).rejects.toThrow()
    await expect(addLog(card, without, 2)).rejects.toThrow()
    await expect(addLog(card, { ...article, adjective: 3 }, 2)).rejects.toThrow()
    // An adjective that a card or an answer names can't be deleted.
    await expect(db.execute(sql`DELETE FROM "words" WHERE "id" = 3`)).rejects.toThrow()
  })

  test('down: removes the adjective cards with their answers and leaves the rest as it was; then up again', async () => {
    expect(await cards()).toHaveLength(3)
    expect(await logs()).toHaveLength(3)

    await run(at, 'down')

    expect({ cards: await cards(), logs: await logs(), shape: await shape() }).toEqual(before)

    await run(at, 'up')

    await addLog(await addCard(adjective), adjective)
    expect(await cards()).toHaveLength(3)
  })
})
