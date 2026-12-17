// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 132's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration before it, then up, down and up again. Runs where a
 * database server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_132_exam_tasks'))

describe.skipIf(!url)('issue 132 migration: exam tasks and forms (real Postgres)', () => {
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

  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration132_${process.pid}`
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
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up makes room for exam content and its conflicts; down leaves the schema as it was, and up works again', async () => {
    const before = await schema()
    const conflict = (collection: string) =>
      db.execute(sql`
        INSERT INTO "import_conflicts" ("title", "status", "collection", "import_key", "incoming_values", "incoming_fingerprint", "worter_version")
        VALUES ('A title', 'open', ${collection}, 'a-key', '{}', 'f', 'v')
      `)
    await conflict('words')

    await run(at, 'up')
    const after = await schema()
    await conflict('exam-tasks')
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "pool") VALUES (1, 'A task', 'sprechen-3', 'form-1')`)
    await db.execute(sql`INSERT INTO "exam_forms" ("id", "title", "number") VALUES (1, 'A form', 1)`)
    await db.execute(sql`INSERT INTO "exam_forms_rels" ("parent_id", "path", "exam_tasks_id") VALUES (1, 'tasks', 1)`)

    // Going back drops the exam content and its conflicts, and nothing else.
    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect((await db.execute(sql`SELECT "collection" FROM "import_conflicts"`)).rows).toEqual([{ collection: 'words' }])

    await run(at, 'up')
    expect(await schema()).toEqual(after)
    // Some twenty tables, made, dropped and made again: seconds on a busy machine.
  }, 60_000)
})
