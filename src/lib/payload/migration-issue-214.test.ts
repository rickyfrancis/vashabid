// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 214's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * with rows of two exams under one import key, and up again. Runs where a database server is configured (CI has one;
 * locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_214_exam_keys'))

describe.skipIf(!url)('issue 214 migration: the exam of content and attempts (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>

  /** Two earlier migrations read the words through Payload; here there are none yet. */
  const payload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {} } }

  const run = async (index: number, direction: 'down' | 'up') =>
    db.transaction(async (tx) => migrations[index][direction]({ db: tx, payload } as never))
  /** Every column, index, constraint, enum value, trigger and function there is. */
  const schema = async () =>
    (
      await db.execute(sql`
        SELECT format('%s.%s %s %s', table_name, column_name, data_type, column_default) AS "part" FROM information_schema.columns WHERE table_schema = 'public'
        UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
        UNION ALL SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        UNION ALL SELECT format('%s: %s', enumtypid::regtype, enumlabel) FROM pg_enum
        UNION ALL SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
        UNION ALL SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
        ORDER BY 1
      `)
    ).rows
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows as Record<string, unknown>[]
  /** An attempt as the app from before the exams writes it: it names none. */
  const attempt = async (id: number, kind: string, task: null | number = null) =>
    db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "kind", "task_id", "day") VALUES (${id}, 1, ${kind}, ${task}, now())`)
  const attempts = () => rows(sql`SELECT "id", "exam" FROM "exam_attempts" ORDER BY "id"`)

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration214_${process.pid}`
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
    for (let index = 0; index < at; index += 1) await run(index, 'up')
    await db.execute(sql`INSERT INTO "users" ("id", "email", "display_name", "role", "account_status") VALUES (1, 'a@example.com', 'A', 'learner', 'active')`)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up gives what is there its exam; down deletes nothing, also with one key in two exams; up works again', async () => {
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "import_key", "_status") VALUES (1, 'A task', 'lesen-1', 'lesen-1-a', 'published')`)
    await db.execute(sql`INSERT INTO "lid_questions" ("id", "number", "topic", "question", "import_key", "_status") VALUES (1, 1, 'staat', 'Frage?', 'allgemein-1', 'published')`)
    await db.execute(sql`INSERT INTO "_lid_questions_v" ("parent_id", "version_question", "version_import_key", "latest") VALUES (1, 'Frage?', 'allgemein-1', true)`)
    await attempt(1, 'lid')
    await attempt(2, 'items', 1)
    const before = await schema()

    await run(at, 'up')
    expect(await attempts()).toEqual([{ exam: 'lid', id: 1 }, { exam: 'dtz-b1', id: 2 }])
    expect(await rows(sql`SELECT "exam" FROM "exam_tasks"`)).toEqual([{ exam: 'dtz-b1' }])
    expect(await rows(sql`SELECT "exam" FROM "lid_questions"`)).toEqual([{ exam: 'lid' }])
    expect(await rows(sql`SELECT "version_exam" FROM "_lid_questions_v"`)).toEqual([{ version_exam: 'lid' }])
    // The app from before the exams serves while a deploy migrates.
    await attempt(3, 'lid')
    expect((await attempts())[2]).toEqual({ exam: 'lid', id: 3 })

    // One key in two exams, and what the learner has on the rows that will lose it.
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "exam", "import_key", "_status") VALUES (2, 'A task', 'lesen-1', 'lid', 'lesen-1-a', 'published')`)
    await db.execute(sql`INSERT INTO "_exam_tasks_v" ("parent_id", "version_exam", "version_import_key", "latest") VALUES (2, 'lid', 'lesen-1-a', true)`)
    await db.execute(sql`INSERT INTO "exam_phrases" ("id", "exam", "import_key", "_status") VALUES (1, 'dtz-b1', 'gruss', 'published'), (2, 'lid', 'gruss', 'published')`)
    await db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "exam", "kind", "task_id", "day") VALUES (4, 1, 'lid', 'items', 2, now())`)
    await db.execute(sql`
      INSERT INTO "review_cards" ("id", "learner_id", "card_type", "phrase_id", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (1, 1, 'phrase', 2, now(), 'new', 0, 0, 0, 0, 0, 0, 0)
    `)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect(await rows(sql`SELECT "id", "import_key" FROM "exam_tasks" ORDER BY "id"`)).toEqual([{ id: 1, import_key: 'lesen-1-a' }, { id: 2, import_key: 'lid:lesen-1-a' }])
    expect(await rows(sql`SELECT "version_import_key" FROM "_exam_tasks_v"`)).toEqual([{ version_import_key: 'lid:lesen-1-a' }])
    expect(await rows(sql`SELECT "id", "import_key" FROM "exam_phrases" ORDER BY "id"`)).toEqual([{ id: 1, import_key: 'gruss' }, { id: 2, import_key: 'lid:gruss' }])
    expect(await rows(sql`SELECT "id", "task_id" FROM "exam_attempts" ORDER BY "id"`)).toEqual([{ id: 1, task_id: null }, { id: 2, task_id: 1 }, { id: 3, task_id: null }, { id: 4, task_id: 2 }])
    expect(await rows(sql`SELECT "phrase_id" FROM "review_cards"`)).toEqual([{ phrase_id: 2 }])

    await run(at, 'up')
    expect(await attempts()).toEqual([{ exam: 'lid', id: 1 }, { exam: 'dtz-b1', id: 2 }, { exam: 'lid', id: 3 }, { exam: 'dtz-b1', id: 4 }])
  })
})
