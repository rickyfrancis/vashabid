// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * Issue 282's migration on a real Postgres, run as `payload migrate` runs it: every migration before it, then up, down
 * with rows that use the new columns present, and up again. Runs where a database server is configured (CI has one; locally
 * `.env.local`).
 */
const url = process.env.DATABASE_URL
const at = migrations.findIndex(({ name }) => name.endsWith('_issue_282_topic_credit_further_pages'))

describe.skipIf(!url)('issue 282 migration: topic credit and further strategy pages (real Postgres)', () => {
  let close: () => Promise<void>
  let db: ReturnType<typeof drizzle>
  let url282: string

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
  beforeAll(async () => {
    expect(at).toBeGreaterThan(0)
    const parsed = new URL(url!)
    const name = `${parsed.pathname.slice(1)}_migration282_${process.pid}`
    const admin = drizzle({ connection: { connectionString: url!, max: 1 } })
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    url282 = parsed.toString()
    db = drizzle({ connection: { connectionString: parsed.toString(), max: 1 } })
    close = async () => {
      await db.$client.end()
      // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
      await admin.$client.end()
    }
    for (let index = 0; index < at; index += 1) await run(index, 'up')
    // Rows as a live database holds them before the change: a task, a letter and a main strategy page, each with a version.
    await db.execute(sql`INSERT INTO "exam_tasks" ("id", "import_key") VALUES (1, 'aufgabe')`)
    await db.execute(sql`INSERT INTO "exam_study_letters" ("id", "import_key") VALUES (1, 'brief')`)
    await db.execute(sql`INSERT INTO "exam_strategy_pages" ("id", "import_key", "import_fingerprint") VALUES (1, 'schreiben.en', 'abc')`)
    await db.execute(sql`INSERT INTO "_exam_strategy_pages_v" ("id", "parent_id", "version_import_key") VALUES (1, 1, 'schreiben.en')`)
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test('up gives up after a while on a locked table, changes nothing, and can be run again', async () => {
    const holder = drizzle({ connection: { connectionString: url282, max: 1 } })
    const before = await schema()
    let release = () => {}
    let locked = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const taken = new Promise<void>((resolve) => (locked = resolve))
    const holding = holder.transaction(async (tx) => {
      await tx.execute(sql`SELECT * FROM "exam_tasks"`)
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

  test('up keeps every row, and down with a credit and a further page present leaves the main page and the old schema', async () => {
    const before = await schema()
    await run(at, 'up')
    const after = await schema()
    expect(await rows(sql`SELECT "id", "topic_idea" FROM "exam_tasks"`)).toEqual([{ id: 1, topic_idea: null }])
    expect(await rows(sql`SELECT "id", "page", "order" FROM "exam_strategy_pages"`)).toEqual([{ id: 1, order: null, page: null }])

    await db.execute(sql`UPDATE "exam_study_letters" SET "topic_idea" = 'Beispiel-Verlag', "import_fingerprint" = 'x', "import_fingerprint_fields" = '["title","topicIdea"]'`)
    await db.execute(sql`INSERT INTO "exam_strategy_pages" ("id", "import_key", "page", "order") VALUES (2, 'schreiben.tips.en', 'tips', 1)`)
    await db.execute(sql`INSERT INTO "_exam_strategy_pages_v" ("id", "parent_id", "version_import_key", "version_page") VALUES (2, 2, 'schreiben.tips.en', 'tips')`)

    await run(at, 'down')
    expect(await schema()).toEqual(before)
    // The further page would pass for a main page without its column; the next import brings it back.
    expect(await rows(sql`SELECT "id", "import_fingerprint" FROM "exam_strategy_pages"`)).toEqual([{ id: 1, import_fingerprint: 'abc' }])
    expect(await rows(sql`SELECT "id" FROM "_exam_strategy_pages_v"`)).toEqual([{ id: 1 }])
    // Without its column the letter would count as edited: it gets its fingerprint again from the next import.
    expect(await rows(sql`SELECT "import_fingerprint", "import_fingerprint_fields" FROM "exam_study_letters"`)).toEqual([{ import_fingerprint: null, import_fingerprint_fields: null }])
    await run(at, 'up')
    expect(await schema()).toEqual(after)
  }, 60_000)
})
