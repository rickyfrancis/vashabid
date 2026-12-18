// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 151's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * with a mock exam, its letter and its spoken answer, and up again. Runs where a database server is configured (CI has
 * one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_151_mock_exams'))

describe.skipIf(!url)('issue 151 migration: mock exams (real Postgres)', () => {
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

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration151_${process.pid}`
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
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "pool") VALUES (1, 'A task', 'sprechen-1', 'form-1')`)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up takes mock exams, their letters and spoken answers; down removes them and leaves the rest as it was; up works again', async () => {
    await db.execute(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "day") VALUES (1, 'paper', now())`)
    const practice = async () => {
      const [{ id }] = (await db.execute(sql`INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "round", "state") VALUES (1, 1, 1, 'draft') RETURNING "id"`)).rows
      return Number(id)
    }
    await practice()
    const before = await schema()

    await run(at, 'up')
    const after = await schema()
    const [{ id: mock }] = (
      await db.execute(sql`
        INSERT INTO "exam_attempts" ("learner_id", "kind", "day", "section", "section_started_at", "form_tasks", "on_paper", "played", "finished_at")
        VALUES (1, 'mock', now(), NULL, now(), '[1]'::jsonb, false, '[]'::jsonb, now()) RETURNING "id"
      `)
    ).rows
    const [{ id: spoken }] = (
      await db.execute(sql`INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "mock_id", "round", "state") VALUES (1, 1, ${mock}, 2, 'done') RETURNING "id"`)
    ).rows
    await db.execute(sql`
      INSERT INTO "exam_recordings" ("learner_id", "answer_id", "kind", "index", "type", "seconds", "bytes", "sent_at", "transcription", "take")
      VALUES (1, ${spoken}, 'step', 0, 'audio/webm', 3, 10, now(), 'done', 'a-take')
    `)
    await db.execute(sql`
      INSERT INTO "exam_submissions" ("learner_id", "task_id", "mock_id", "round", "version", "mode", "state", "text")
      VALUES (1, 1, ${mock}, 1, 1, 'exam', 'draft', 'Hallo')
    `)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    // What only a mock exam has is gone with it; practice stays.
    expect(await count(sql`SELECT count(*) FROM "exam_attempts"`)).toBe(1)
    expect(await count(sql`SELECT count(*) FROM "exam_speaking_answers"`)).toBe(1)
    expect(await count(sql`SELECT count(*) FROM "exam_recordings"`)).toBe(0)
    expect(await count(sql`SELECT count(*) FROM "exam_submissions"`)).toBe(0)

    await run(at, 'up')
    expect(await schema()).toEqual(after)
  })
})
