// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { loadExampleCatalogue } from '@/lib/lid-import/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { releaseSharedImportKeys, setLidAttemptsExam } from './several-exams'

/**
 * What the migration of #214 runs besides the generated schema changes, on a real Postgres: the test "Leben in
 * Deutschland" stays of the exam `lid` whoever writes it, and the way down gives no two documents one key.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('the migration to several exams (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let learner: number
  const mediaDirBefore = process.env.MEDIA_DIR

  const db = () => (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }> } }).drizzle
  const rows = async (query: ReturnType<typeof sql>) => (await db().execute(query)).rows

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('several_exams'))
    for (const exam of ['dtz-b1', 'lid']) {
      const copy = bundleCopy()
      copy.write('bundle.json', { exam })
      await loadExamBundle(payload, readExamBundle(copy.directory))
      copy.drop()
    }
    await loadExampleCatalogue(payload)
    learner = (
      await payload.create({
        collection: 'users',
        context: { [SEED_CONTEXT_FLAG]: true },
        data: { accountStatus: 'active', displayName: 'Learner', email: 'migration@example.com', password: 'a-long-enough-password', role: 'learner', supportMode: 'en', uiLocale: 'en' },
        overrideAccess: true,
      })
    ).id
  }, 240_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  test('tests "Leben in Deutschland" written without the exam are of the exam lid, before and after', async () => {
    const insert = (day: string) =>
      rows(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "day") VALUES (${learner}, 'lid', ${day}::timestamptz) RETURNING "id"`)
    const [{ id: before }] = await insert('2026-06-01')
    await setLidAttemptsExam(db())
    const [{ id: after }] = await insert('2026-06-02')
    for (const id of [before, after]) {
      expect((await payload.findByID({ collection: 'exam-attempts', id: Number(id), overrideAccess: true })).exam).toBe('lid')
    }
    // Nor does a later write move one.
    await rows(sql`UPDATE "exam_attempts" SET "exam" = 'dtz-b1' WHERE "id" = ${Number(after)}`)
    expect(await rows(sql`SELECT "exam" FROM "exam_attempts" WHERE "id" = ${Number(after)}`)).toEqual([{ exam: 'lid' }])
    // Again is harmless, and other kinds keep their exam.
    await setLidAttemptsExam(db())
    expect(await rows(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "day") VALUES (${learner}, 'paper', now()) RETURNING "exam"`)).toEqual([{ exam: 'dtz-b1' }])
  })

  test('the way down renames the keys two exams hold and deletes nothing', async () => {
    const idOf = async (table: string, exam: string, key: string) =>
      Number((await rows(sql`SELECT "id" FROM ${sql.identifier(table)} WHERE "exam" = ${exam} AND "import_key" = ${key}`))[0].id)
    const [{ import_key: questionKey }] = await rows(sql`SELECT "import_key" FROM "lid_questions" ORDER BY "id" LIMIT 1`)
    const question = await idOf('lid_questions', 'lid', String(questionKey))
    // A question of another exam under the same key: here the `lid` one keeps the plain key.
    await rows(sql`INSERT INTO "lid_questions" ("exam", "import_key", "number", "topic", "question", "_status") VALUES ('dtz-b1', ${String(questionKey)}, 1, 'staat', 'Frage?', 'published')`)

    // What the learner has points at the rows that lose their key.
    const task = await idOf('exam_tasks', 'lid', 'beispiel-lesen-3')
    const [{ import_key: phraseKey }] = await rows(sql`SELECT "import_key" FROM "exam_phrases" ORDER BY "id" LIMIT 1`)
    const phrase = await idOf('exam_phrases', 'lid', String(phraseKey))
    const [{ id: attempt }] = await rows(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "task_id", "day") VALUES (${learner}, 'lid', 'items', ${task}, now()) RETURNING "id"`)
    const card = await payload.create({
      collection: 'review-cards',
      data: { cardType: 'phrase', difficulty: 0, due: new Date().toISOString(), elapsedDays: 0, lapses: 0, learner, learningStep: 0, phrase, reps: 0, scheduledDays: 0, stability: 0, state: 'new' } as never,
      overrideAccess: true,
    })

    const tables = ['exam_tasks', 'exam_forms', 'exam_phrases', 'exam_study_letters', 'exam_strategy_pages', 'exam_list_entries', 'lid_questions']
    const counted = async () => Promise.all(tables.map(async (table) => Number((await rows(sql`SELECT count(*) AS "n" FROM ${sql.identifier(table)}`))[0].n)))
    const before = await counted()
    await releaseSharedImportKeys(db())

    expect(await counted()).toEqual(before)
    // The old unique indexes can be made again.
    for (const table of tables) await rows(sql`CREATE UNIQUE INDEX ${sql.identifier(`old_${table}_import_key`)} ON ${sql.identifier(table)} ("import_key")`)
    const keyOf = async (table: string, id: number) => (await rows(sql`SELECT "import_key" FROM ${sql.identifier(table)} WHERE "id" = ${id}`))[0].import_key
    const versionKeys = async (table: string, id: number) =>
      new Set((await rows(sql`SELECT "version_import_key" AS "key" FROM ${sql.identifier(`_${table}_v`)} WHERE "parent_id" = ${id}`)).map(({ key }) => key))
    expect(await keyOf('exam_tasks', task)).toBe('lid:beispiel-lesen-3')
    expect(await versionKeys('exam_tasks', task)).toEqual(new Set(['lid:beispiel-lesen-3']))
    expect(await keyOf('exam_tasks', await idOf('exam_tasks', 'dtz-b1', 'beispiel-lesen-3'))).toBe('beispiel-lesen-3')
    expect(await keyOf('exam_phrases', phrase)).toBe(`lid:${phraseKey}`)
    expect(await keyOf('lid_questions', question)).toBe(questionKey)
    expect(await rows(sql`SELECT "import_key" FROM "lid_questions" WHERE "exam" = 'dtz-b1'`)).toEqual([{ import_key: `dtz-b1:${questionKey}` }])
    expect(await rows(sql`SELECT "task_id" FROM "exam_attempts" WHERE "id" = ${Number(attempt)}`)).toEqual([{ task_id: task }])
    expect(await rows(sql`SELECT "phrase_id" FROM "review_cards" WHERE "id" = ${card.id}`)).toEqual([{ phrase_id: phrase }])
  })
})
