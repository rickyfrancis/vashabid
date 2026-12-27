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
  let url214: string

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
    url214 = parsed.toString()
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

  test('up gives up after a while on a locked table, changes nothing, and can be run again', async () => {
    const holder = drizzle({ connection: { connectionString: url214, max: 1 } })
    const before = await schema()
    let release = () => {}
    let locked = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const taken = new Promise<void>((resolve) => (locked = resolve))
    // As a learner's long read would hold it.
    const holding = holder.transaction(async (tx) => {
      await tx.execute(sql`SELECT * FROM "exam_attempts"`)
      locked()
      await held
    })
    try {
      await taken
      await expect(run(at, 'up')).rejects.toMatchObject({ cause: { code: '55P03' } })
    } finally {
      release()
      await holding
      await holder.$client.end()
    }
    expect(await schema()).toEqual(before)
  }, 60_000)

  test('up gives what is there its exam; down deletes nothing, also with one key in two exams; up works again', async () => {
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "import_key", "_status") VALUES (1, 'A task', 'lesen-1', 'lesen-1-a', 'published')`)
    await db.execute(sql`INSERT INTO "lid_questions" ("id", "number", "topic", "question", "import_key", "_status") VALUES (1, 1, 'staat', 'Frage?', 'allgemein-1', 'published')`)
    await db.execute(sql`INSERT INTO "_lid_questions_v" ("parent_id", "version_question", "version_import_key", "latest") VALUES (1, 'Frage?', 'allgemein-1', true)`)
    await attempt(1, 'lid')
    await attempt(2, 'items', 1)
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "import_key", "_status") VALUES (3, 'A task', 'lesen-1', 'um:18-uhr', 'published')`)
    const before = await schema()

    await run(at, 'up')
    expect(await attempts()).toEqual([{ exam: 'lid', id: 1 }, { exam: 'dtz-b1', id: 2 }])
    expect(await rows(sql`SELECT "exam" FROM "exam_tasks"`)).toEqual([{ exam: 'dtz-b1' }, { exam: 'dtz-b1' }])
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
    expect(await rows(sql`SELECT "id", "import_key" FROM "exam_tasks" ORDER BY "id"`)).toEqual([{ id: 1, import_key: 'lesen-1-a' }, { id: 2, import_key: 'lid:lesen-1-a' }, { id: 3, import_key: 'um:18-uhr' }])
    expect(await rows(sql`SELECT "version_import_key" FROM "_exam_tasks_v"`)).toEqual([{ version_import_key: 'lid:lesen-1-a' }])
    expect(await rows(sql`SELECT "id", "import_key" FROM "exam_phrases" ORDER BY "id"`)).toEqual([{ id: 1, import_key: 'gruss' }, { id: 2, import_key: 'lid:gruss' }])
    expect(await rows(sql`SELECT "id", "task_id" FROM "exam_attempts" ORDER BY "id"`)).toEqual([{ id: 1, task_id: null }, { id: 2, task_id: 1 }, { id: 3, task_id: null }, { id: 4, task_id: 2 }])
    expect(await rows(sql`SELECT "phrase_id" FROM "review_cards"`)).toEqual([{ phrase_id: 2 }])

    await run(at, 'up')
    // Task 2 is of the exam lid, so the attempt at it is again too.
    expect(await attempts()).toEqual([{ exam: 'lid', id: 1 }, { exam: 'dtz-b1', id: 2 }, { exam: 'lid', id: 3 }, { exam: 'lid', id: 4 }])
  }, 60_000)

  /** Every document of keyed content, with its exam and key, and what follows a document's exam or key. */
  const state = async () => {
    const all = async (query: string) => (await db.execute(sql.raw(query))).rows
    const tables = ['exam_tasks', 'exam_forms', 'exam_phrases', 'exam_study_letters', 'exam_strategy_pages', 'exam_list_entries', 'lid_questions']
    return Object.fromEntries(
      await Promise.all(
        [
          ...tables.map((table) => [table, `SELECT "id", "exam", "import_key" FROM "${table}" ORDER BY "id"`]),
          ...tables.map((table) => [`versions of ${table}`, `SELECT "parent_id", "version_exam", "version_import_key" FROM "_${table}_v" ORDER BY "id"`]),
          ['conflicts', 'SELECT "id", "import_key" FROM "import_conflicts" ORDER BY "id"'],
          ['attempts', 'SELECT "id", "exam" FROM "exam_attempts" ORDER BY "id"'],
          ['audio', 'SELECT "id", "exam" FROM "exam_audio" ORDER BY "id"'],
          ['dictations', 'SELECT "id", "exam" FROM "exam_dictations" ORDER BY "id"'],
        ].map(async ([name, query]) => [name, await all(query)]),
      ),
    ) as Record<string, Record<string, unknown>[]>
  }

  test('down and up again, twice, keep the exam and key of a second exam’s content, and conflicts follow', async () => {
    // The second exam's content: a key of its own in every table, beside the ones shared with DTZ B1.
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "exam", "import_key", "_status") VALUES (4, 'B', 'lesen-1', 'lid', 'nur-lid', 'published'), (5, 'C', 'lesen-1', 'dtz-b1', 'lid-kurs', 'published'), (6, 'D', 'lesen-1', 'dtz-b1', 'dtz-b1:kurs', 'published'), (7, 'E', 'lesen-1', 'lid', NULL, 'published')`)
    await db.execute(sql`INSERT INTO "_exam_tasks_v" ("parent_id", "version_exam", "version_import_key", "latest") VALUES (4, 'lid', 'nur-lid', true), (6, 'dtz-b1', 'dtz-b1:kurs', true)`)
    await db.execute(sql`INSERT INTO "exam_forms" ("id", "exam", "title", "number", "import_key", "_status") VALUES (1, 'lid', 'F', 1, 'form-1', 'published')`)
    await db.execute(sql`INSERT INTO "exam_study_letters" ("id", "exam", "import_key", "_status") VALUES (1, 'lid', 'brief', 'published')`)
    await db.execute(sql`INSERT INTO "exam_strategy_pages" ("id", "exam", "import_key", "_status") VALUES (1, 'lid', 'lesen-1.en', 'published')`)
    await db.execute(sql`INSERT INTO "exam_list_entries" ("id", "exam", "import_key", "_status") VALUES (1, 'lid', 'Amt|noun', 'published')`)
    await db.execute(sql`INSERT INTO "lid_questions" ("id", "exam", "number", "topic", "question", "import_key", "_status") VALUES (2, 'dtz-b1', 1, 'staat', 'Frage?', 'allgemein-1', 'published')`)
    await db.execute(sql`INSERT INTO "exam_audio" ("id", "exam", "task_id", "transcript", "recording_file", "recording_seconds") VALUES (1, 'lid', 4, 'x', 'a.mp3', 1)`)
    await db.execute(sql`INSERT INTO "exam_dictations" ("id", "exam", "learner_id", "task_id", "sentence", "sentence_hash") VALUES (1, 'lid', 1, 4, 0, 'x')`)
    // A mock of the second exam's form names no task.
    await db.execute(sql`INSERT INTO "exam_attempts" ("id", "learner_id", "exam", "kind", "form_id", "day") VALUES (5, 1, 'lid', 'mock', 1, now())`)
    const conflict = async (id: number, collection: string, key: string, column: string, document: number) => {
      await db.execute(sql`INSERT INTO "import_conflicts" ("id", "title", "status", "collection", "import_key", "incoming_values", "incoming_fingerprint", "worter_version") VALUES (${id}, 'T', 'open', ${collection}, ${key}, '{}'::jsonb, 'x', '1')`)
      await db.execute(sql`INSERT INTO "import_conflicts_rels" ("parent_id", "path", ${sql.identifier(column)}) VALUES (${id}, 'document', ${document})`)
    }
    await conflict(1, 'exam-tasks', 'lesen-1-a', 'exam_tasks_id', 1)
    await conflict(2, 'exam-tasks', 'lesen-1-a', 'exam_tasks_id', 2)
    await conflict(3, 'exam-forms', 'form-1', 'exam_forms_id', 1)
    await conflict(4, 'lid-questions', 'allgemein-1', 'lid_questions_id', 2)
    const before = await state()

    await run(at, 'down')
    const down = (await db.execute(sql`SELECT "id", "import_key" FROM "import_conflicts" ORDER BY "id"`)).rows
    expect(down).toEqual([{ id: 1, import_key: 'lesen-1-a' }, { id: 2, import_key: 'lid:lesen-1-a' }, { id: 3, import_key: 'lid:form-1' }, { id: 4, import_key: 'dtz-b1:allgemein-1' }])

    await run(at, 'up')
    const after = await state()
    // Without a key there is nothing to carry the exam: such a document, written in the admin, comes back as DTZ B1's.
    expect(after).toEqual({ ...before, exam_tasks: before.exam_tasks.map((task) => (task.id === 7 ? { ...task, exam: 'dtz-b1' } : task)) })

    await run(at, 'down')
    await run(at, 'up')
    expect(await state()).toEqual(after)
  }, 60_000)
})
