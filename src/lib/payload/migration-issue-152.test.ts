// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 152's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration before it, then up, down with rows of every kind it brings,
 * and up again. Runs where a database server is configured (CI has one;
 * locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_152_leben_in_deutschland'))

describe.skipIf(!url)('issue 152 migration: "Leben in Deutschland" (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }
  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  /** Every column, index, constraint and enum value there is. */
  const schema = async () =>
    (
      await db.execute(sql`
        SELECT format('%s.%s %s', table_name, column_name, data_type) AS "part" FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        UNION ALL SELECT format('%s: %s', enumtypid::regtype, enumlabel) FROM pg_enum
        ORDER BY 1
      `)
    ).rows
  const count = async (query: ReturnType<typeof sql>) => Number((await db.execute(query)).rows[0].count)
  const scheduling = sql.raw(`now(), 'review', 30, 5, 0, 30, 1, 0, 0`)

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration152_${process.pid}`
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
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up takes the catalogue, question cards and tests; down leaves the schema and the rest as it was, also with them; up works again', async () => {
    await db.execute(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "day") VALUES (1, 'paper', now())`)
    const before = await schema()

    await run(at, 'up')
    const after = await schema()
    const question = () => db.execute(sql`INSERT INTO "lid_questions" ("id", "number", "topic", "question", "answer", "import_key", "_status") VALUES (1, 1, 'staat', 'Frage?', 'a', 'allgemein-1', 'published')`)
    await question()
    await db.execute(sql`INSERT INTO "lid_questions_options" ("_order", "_parent_id", "id", "text") SELECT n, 1, 'o' || n, 'Option ' || n FROM generate_series(1, 4) n`)
    await db.execute(sql`INSERT INTO "_lid_questions_v" ("parent_id", "version_question", "latest") VALUES (1, 'Frage?', true)`)
    const card = () =>
      db.execute(sql`
        INSERT INTO "review_cards" ("id", "learner_id", "card_type", "question_id", "known", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
        VALUES (1, 1, 'question', 1, true, ${scheduling})
      `)
    await card()
    // One card a question, and a question card names its question.
    await expect(db.execute(sql`INSERT INTO "review_cards" ("learner_id", "card_type", "question_id", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step") VALUES (1, 'question', 1, ${scheduling})`)).rejects.toThrow()
    await expect(db.execute(sql`INSERT INTO "review_cards" ("learner_id", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step") VALUES (1, 'question', ${scheduling})`)).rejects.toThrow()
    await db.execute(sql`
      INSERT INTO "review_logs" ("learner_id", "card_id", "question_id", "rating", "reviewed_at", "review_number",
        "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
        "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
      VALUES (1, 1, 1, 'easy', now(), 1, now(), 'new', 0, 0, 0, 0, 0, 0, 0, ${scheduling})
    `)
    await db.execute(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "day", "asked", "answers") VALUES (1, 'lid', now(), '[1]'::jsonb, '{"0": "a"}'::jsonb)`)
    await db.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "lid_date", "lid_state", "shown", "ticked", "planned_from")
      VALUES (1, now(), 'bayern', '["review", "lid", "reading"]'::jsonb, '{"lid": true, "review": true}'::jsonb, '{"cards": 3, "lid": {"first": true}}'::jsonb)
    `)
    await db.execute(sql`INSERT INTO "import_conflicts" ("id", "title", "collection", "import_key", "incoming_values", "incoming_fingerprint", "worter_version") VALUES (1, 'Frage', 'lid-questions', 'allgemein-1', '{}'::jsonb, 'x', 'v')`)
    await db.execute(sql`INSERT INTO "import_conflicts_rels" ("parent_id", "path", "lid_questions_id") VALUES (1, 'document', 1)`)
    await db.execute(sql`INSERT INTO "payload_locked_documents" ("id") VALUES (1)`)
    await db.execute(sql`INSERT INTO "payload_locked_documents_rels" ("parent_id", "path", "lid_questions_id") VALUES (1, 'document', 1)`)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect(await count(sql`SELECT count(*) FROM "exam_attempts" WHERE "kind" = 'paper'`)).toBe(1)
    expect(await count(sql`SELECT count(*) FROM "exam_attempts"`)).toBe(1)
    expect(await count(sql`SELECT count(*) FROM "review_cards"`)).toBe(0)
    expect(await count(sql`SELECT count(*) FROM "import_conflicts"`)).toBe(0)
    // The site as it was knows no such entry of a day's plan.
    expect((await db.execute(sql`SELECT "shown", "ticked", "planned_from" FROM "exam_profiles"`)).rows).toEqual([
      { planned_from: { cards: 3 }, shown: ['review', 'reading'], ticked: { review: true } },
    ])

    await run(at, 'up')
    expect(await schema()).toEqual(after)
    await question()
    await card()
  })
})
