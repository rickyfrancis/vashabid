// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { migrations } from '../../../migrations'

/**
 * The migration for memory hooks (#86), run on a real Postgres after every
 * earlier one: up, down and up again, with a learner's profile in it. The
 * database is the test's own and dropped after.
 */
const url = process.env.DATABASE_URL

/** What earlier migrations ask of Payload while the database holds no content. */
const emptyPayload = { find: async () => ({ docs: [], hasNextPage: false }), logger: { info: () => {}, warn: () => {} } }

describe.skipIf(!url)('issue 86 migration: memory hooks and gender images (real Postgres)', () => {
  const at = migrations.findIndex(({ name }) => name.endsWith('_issue_86_memory_hooks'))
  const migration = migrations[at]
  let admin: ReturnType<typeof connect>
  let db: ReturnType<typeof connect>
  let name: string

  const connect = (connectionString: string) => drizzle({ connection: { connectionString, max: 1 } })
  const run = (step: 'down' | 'up', { down, up } = migration) =>
    (step === 'up' ? up : down)({ db, payload: emptyPayload, req: {} } as never)
  const rows = async (query: string) => (await db.execute(sql.raw(query))).rows
  const tables = async () =>
    (await rows(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`)).map((row) => row.tablename)
  const columns = async () =>
    (
      await rows(
        `SELECT table_name || '.' || column_name AS name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1`,
      )
    ).map((row) => row.name)

  beforeAll(async () => {
    const parsed = new URL(url!)
    name = `${parsed.pathname.slice(1)}_migration86_${process.pid}`
    admin = connect(url!)
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin.execute(sql.raw(`CREATE DATABASE "${name}"`))
    parsed.pathname = `/${name}`
    db = connect(parsed.toString())
    for (const earlier of migrations.slice(0, at)) await run('up', earlier)
  }, 120_000)

  afterAll(async () => {
    await db?.$client.end()
    // Not by force: the pool ends before its connection has closed, and Postgres waits for that.
    await admin?.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}"`))
    await admin?.$client.end()
  }, 60_000)

  test('adds the collections and the switch, on for every stored profile; down takes away just that, and up works again', async () => {
    await db.execute(sql.raw(`
      INSERT INTO users (email, display_name) VALUES ('maria@example.com', 'Maria');
      INSERT INTO learner_profiles (user_id, primary_support_language, learning_goal, practice_style, daily_study_target, german_level)
      SELECT id, (enum_range(NULL::enum_learner_profiles_primary_support_language))[1], (enum_range(NULL::enum_learner_profiles_learning_goal))[1],
        (enum_range(NULL::enum_learner_profiles_practice_style))[1], (enum_range(NULL::enum_learner_profiles_daily_study_target))[1], 'A1' FROM users;
    `))
    const [tablesBefore, columnsBefore] = [await tables(), await columns()]

    await run('up')

    const added = (await tables()).filter((table) => !tablesBefore.includes(table))
    expect(added).toEqual(['_gender_images_v', '_memory_hooks_v', 'gender_images', 'learner_hooks', 'memory_hooks'])
    expect(await rows('SELECT gender_images FROM learner_profiles')).toEqual([{ gender_images: true }])

    await run('down')

    expect(await tables()).toEqual(tablesBefore)
    expect(await columns()).toEqual(columnsBefore)
    expect(await rows('SELECT german_level FROM learner_profiles')).toEqual([{ german_level: 'A1' }])

    await run('up')
    expect(await rows('SELECT gender_images FROM learner_profiles')).toEqual([{ gender_images: true }])
  }, 60_000)
})
