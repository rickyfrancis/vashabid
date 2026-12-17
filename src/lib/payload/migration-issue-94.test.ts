// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 94's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration in order, each in its own transaction, then this one's down
 * and up again with cards of each kind in the table. Runs where a database
 * server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_94_pattern_cards'))

describe.skipIf(!url)('issue 94 migration: pattern cards (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows
  const uniques = async () =>
    (await rows(sql`SELECT indexname FROM pg_indexes WHERE tablename = 'review_cards' AND indexname LIKE '%_unique' ORDER BY indexname`)).map(
      ({ indexname }) => indexname,
    )
  /** Which of the two tables' columns and checks of #94 there are, and whether a word is required. */
  const shape = async () => ({
    checks: (await rows(sql`SELECT conname FROM pg_constraint WHERE conname LIKE 'review_%_word_or_pattern_check' ORDER BY conname`)).map(({ conname }) => conname),
    columns: (
      await rows(sql`
        SELECT table_name || '.' || column_name || ' ' || is_nullable AS name FROM information_schema.columns
        WHERE table_name IN ('review_cards', 'review_logs') AND column_name IN ('word_id', 'noun_id', 'pattern') ORDER BY 1`)
    ).map(({ name }) => name),
  })

  async function addCard(type: string, { partner = null }: { partner?: null | number } = {}): Promise<number> {
    const [{ id }] = (await rows(sql`
      INSERT INTO "review_cards" ("learner_id", "word_id", "partner_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (1, 1, ${partner}, ${type}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0) RETURNING "id"`)) as { id: number }[]
    return id
  }
  async function addPatternCard(pattern: string): Promise<number> {
    const [{ id }] = (await rows(sql`
      INSERT INTO "review_cards" ("learner_id", "pattern", "noun_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (1, ${pattern}, 2, 'pattern', now(), 'new', 0, 0, 0, 0, 0, 0, 0) RETURNING "id"`)) as { id: number }[]
    return id
  }
  const logWordCard = (card: number) =>
    db.execute(sql`
      INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "rating", "reviewed_at", "review_number",
        "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
        "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
      VALUES (1, ${card}, 1, 'again', now(), 1, now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'learning', 0, 0, 0, 0, 1, 0, 0)`)
  const logPatternCard = (card: number, pattern: string) =>
    db.execute(sql`
      INSERT INTO "review_logs" ("learner_id", "card_id", "pattern", "noun_id", "rating", "reviewed_at", "review_number",
        "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
        "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
      VALUES (1, ${card}, ${pattern}, 2, 'again', now(), 1, now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'learning', 0, 0, 0, 0, 1, 0, 0)`)

  beforeAll(async () => {
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration94_${process.pid}`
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
    for (let index = 0; index < at; index++) await run(index, 'up')
    await db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (1, 'a@example.com', 'A', 'learner', 'active')`)
    for (const id of [1, 2]) {
      await db.execute(sql`INSERT INTO "words" ("id", "headword", "lemma", "slug") VALUES (${id}, ${`w${id}`}, ${`w${id}`}, ${`w${id}`})`)
    }
    // What a learner has before this migration: a card of each older kind, each answered once.
    for (const [type, partner] of [['meaning', null], ['collocation', 2], ['present-forms', null]] as const) {
      await logWordCard(await addCard(type, { partner }))
    }
    before = { cards: await cards(), logs: await logs(), shape: await shape(), uniques: await uniques() }
    await run(at, 'up')
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const cards = () => rows(sql`SELECT "id", "card_type", "word_id", "partner_id" FROM "review_cards" ORDER BY "id"`)
  const logs = () => rows(sql`SELECT "id", "card_id", "word_id" FROM "review_logs" ORDER BY "id"`)
  let before: Record<'cards' | 'logs' | 'shape' | 'uniques', unknown>

  const DATIVE = 'article:dative:definite:feminine'

  test('up: keeps every card and answer, and takes pattern cards, one per pattern', async () => {
    expect({ cards: await cards(), logs: await logs() }).toEqual({ cards: (before as { cards: unknown }).cards, logs: (before as { logs: unknown }).logs })
    expect(await shape()).toEqual({
      checks: ['review_cards_word_or_pattern_check', 'review_logs_word_or_pattern_check'],
      columns: ['review_cards.noun_id YES', 'review_cards.pattern YES', 'review_cards.word_id YES', 'review_logs.noun_id YES', 'review_logs.pattern YES', 'review_logs.word_id YES'],
    })

    await logPatternCard(await addPatternCard(DATIVE), DATIVE)
    await logPatternCard(await addPatternCard('article:dative:definite:neuter'), 'article:dative:definite:neuter')

    await expect(addPatternCard(DATIVE)).rejects.toThrow()
    await expect(addCard('pattern')).rejects.toThrow()
    await expect(addCard('meaning')).rejects.toThrow()
    // A word that cards or answers name still can't be deleted.
    for (const id of [1, 2]) await expect(db.execute(sql`DELETE FROM "words" WHERE "id" = ${id}`)).rejects.toThrow()
  })

  test('down: removes the pattern cards with their answers and leaves the rest as it was; then up again', async () => {
    expect(await cards()).toHaveLength(5)
    expect(await logs()).toHaveLength(5)

    await run(at, 'down')

    expect({ cards: await cards(), logs: await logs(), shape: await shape(), uniques: await uniques() }).toEqual(before)
    await expect(addCard('meaning')).rejects.toThrow()
    await expect(addCard('collocation', { partner: 2 })).rejects.toThrow()
    await expect(addCard('present-forms')).rejects.toThrow()
    await expect(addCard('pattern')).rejects.toThrow()

    await run(at, 'up')

    await addPatternCard(DATIVE)
    await expect(addPatternCard(DATIVE)).rejects.toThrow()
  })
})
