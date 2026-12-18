// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 157's migration on a real Postgres, run as `payload migrate` runs it:
 * every migration before it, then up, down with rows of every kind it brings,
 * and up again. Runs where a database server is configured (CI has one;
 * locally `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_157_handwritten_letters'))

describe.skipIf(!url)('issue 157 migration: handwritten letters and a person\'s points (real Postgres)', () => {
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
    const name = `${parsed.pathname.slice(1)}_migration157_${process.pid}`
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
    await db.execute(sql`INSERT INTO "exam_tasks" ("id") VALUES (1)`)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up takes handwritten letters, their photos and a person\'s points; down leaves the schema and the letters as they were, also with them; up works again', async () => {
    const letter = (version: number) =>
      db.execute(sql`
        INSERT INTO "exam_submissions" ("id", "learner_id", "task_id", "round", "version", "mode", "state", "text")
        VALUES (${version}, 1, 1, 1, ${version}, 'practice', 'done', 'Sehr geehrte Frau Lorenz')
      `)
    await letter(1)
    const before = await schema()

    await run(at, 'up')
    const after = await schema()
    await letter(2)
    const handwriting = () => db.execute(sql`INSERT INTO "exam_handwritings" ("id", "learner_id", "letter_id", "task_id", "state", "types_itself") VALUES (1, 1, 1, 1, 'done', true)`)
    await handwriting()
    // One handwriting a letter, and one photo for each place.
    await expect(db.execute(sql`INSERT INTO "exam_handwritings" ("learner_id", "letter_id", "task_id", "state") VALUES (1, 1, 1, 'draft')`)).rejects.toThrow()
    const photo = () => db.execute(sql`INSERT INTO "exam_letter_photos" ("learner_id", "handwriting_id", "index", "bytes", "sent_at", "file") VALUES (1, 1, 1, 100, now(), 'a.jpg')`)
    await photo()
    await expect(photo()).rejects.toThrow()
    await db.execute(sql`UPDATE "exam_submissions" SET "person_points" = '{"points": {"task": 4}, "role": "teacher"}'::jsonb WHERE "id" = 2`)
    await db.execute(sql`INSERT INTO "payload_locked_documents" ("id") VALUES (1)`)
    await db.execute(sql`INSERT INTO "payload_locked_documents_rels" ("parent_id", "path", "exam_handwritings_id", "exam_letter_photos_id") VALUES (1, 'document', 1, NULL), (1, 'document', NULL, 1)`)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    expect(await count(sql`SELECT count(*) FROM "exam_submissions"`)).toBe(2)
    expect(await count(sql`SELECT count(*) FROM "payload_locked_documents_rels"`)).toBe(0)

    await run(at, 'up')
    expect(await schema()).toEqual(after)
    await handwriting()
    await photo()
  })
})
