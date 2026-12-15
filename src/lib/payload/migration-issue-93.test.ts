// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 93's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration in order, each in its own transaction, then this one's down
 * and up again with cards of each kind in the table. Runs where a database
 * server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_93_form_cards'))

describe.skipIf(!url)('issue 93 migration: form cards (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows
  const indexes = async () =>
    (
      await rows(
        sql`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'review_cards' AND indexname LIKE '%_unique' ORDER BY indexname`,
      )
    ).map(({ indexdef, indexname }) => [indexname, String(indexdef).includes('UNIQUE')])
  const card = (type: string, partner: null | number = null) =>
    db.execute(sql`
      INSERT INTO "review_cards" ("learner_id", "word_id", "partner_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (1, 1, ${partner}, ${type}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0) RETURNING "id"`)

  beforeAll(async () => {
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration93_${process.pid}`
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
    for (let index = 0; index <= at; index++) await run(index, 'up')
    await db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (1, 'a@example.com', 'A', 'learner', 'active')`)
    for (const id of [1, 2]) {
      await db.execute(sql`INSERT INTO "words" ("id", "headword", "lemma", "slug") VALUES (${id}, ${`w${id}`}, ${`w${id}`}, ${`w${id}`})`)
    }
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const all = [
    ['review_cards_form_card_unique', true],
    ['review_cards_pair_unique', true],
    ['review_cards_word_card_unique', true],
  ]

  test('up: form cards are one per learner and verb, beside the word and collocation cards; the option is off with 5 a day', async () => {
    for (const [type, partner] of [['meaning', null], ['collocation', 2], ['present-forms', null]] as const) {
      await card(type, partner)
      await expect(card(type, partner)).rejects.toThrow()
    }
    expect(await indexes()).toEqual(all)
    expect(
      await rows(sql`
        SELECT column_name, column_default FROM information_schema.columns
        WHERE table_name = 'learner_profiles' AND column_name IN ('form_cards', 'daily_new_form_card_limit') ORDER BY column_name`),
    ).toEqual([
      { column_default: '5', column_name: 'daily_new_form_card_limit' },
      { column_default: 'false', column_name: 'form_cards' },
    ])
  })

  test('down: removes form cards with their log, keeps the other cards and their uniques; then up again', async () => {
    const cards = (await rows(sql`SELECT "id", "card_type" FROM "review_cards" ORDER BY "id"`)) as { card_type: string; id: number }[]
    for (const { id } of cards) {
      await db.execute(sql`
        INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "rating", "reviewed_at", "review_number",
          "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
          "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
        VALUES (1, ${id}, 1, 'again', now(), 1, now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'learning', 0, 0, 0, 0, 1, 0, 0)`)
    }

    await run(at, 'down')

    expect(await rows(sql`SELECT "card_type" FROM "review_cards" ORDER BY "id"`)).toEqual([{ card_type: 'meaning' }, { card_type: 'collocation' }])
    expect(await rows(sql`SELECT count(*)::integer AS "entries" FROM "review_logs"`)).toEqual([{ entries: 2 }])
    expect(await indexes()).toEqual(all.slice(1))
    await expect(card('meaning')).rejects.toThrow()
    await expect(card('collocation', 2)).rejects.toThrow()
    await expect(card('present-forms')).rejects.toThrow()

    await run(at, 'up')

    expect(await indexes()).toEqual(all)
    await card('present-forms')
  })
})
