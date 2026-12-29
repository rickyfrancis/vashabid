import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { storedDay, type Day } from '../days'
import { withChanges, type AnsweredAt, type Changes, type KeptAnswers } from '../item-tasks/rules'
import type { AnswerKey, SheetAnswers } from './check'
import type { Start, StartTest } from './input'
import type { SheetLook } from './looks'
import type { Mark } from './pen'
import type { SourceKind } from './source'
import { marksOf, parseKey, parseParts, parseSheet, storedMarks } from './stored'
import type { SheetPart } from './table'
import type { SheetData, SheetTest } from './types'

/** A test as the server has it, with its key: never for a page as it is. */
export interface StoredTest extends SheetTest {
  key: AnswerKey
  parts: SheetPart[]
}

/** An answer sheet as it is stored. */
export interface StoredSheet {
  answeredAt: AnsweredAt
  answers: SheetAnswers
  attemptNumber: number
  day: Day
  finishedAt: Date | null
  id: number
  results: Record<string, boolean> | null
  sheet: SheetData
  test: StoredTest
}

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/** As for the other attempts: an error of drizzle or Postgres holds what was to be written, so only its kind leaves. */
async function withoutAnswers<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    const kind = kindOf(error)
    throw Object.assign(new Error(`An answer sheet could not be read or written (${kind}).`), { name: kind })
  }
}

const sheetColumns = sql`a."id", a."day", a."finished_at", a."attempt_number", a."answers", a."answered_at", a."results", a."sheet",
  t."id" AS "test_id", t."learner_id" AS "test_learner", t."name", t."source", t."address", t."video_id", t."parts", t."answer_key"`

const testOf = (row: Record<string, unknown>): StoredTest => ({
  address: String(row.address),
  id: Number(row.test_id),
  key: parseKey(row.answer_key),
  name: String(row.name),
  parts: parseParts(row.parts),
  prepared: row.test_learner === null,
  source: row.source as SourceKind,
  videoId: (row.video_id ?? null) as null | string,
})

const toSheet = (row: Record<string, unknown>): StoredSheet => ({
  answeredAt: (row.answered_at ?? {}) as AnsweredAt,
  answers: (row.answers ?? {}) as SheetAnswers,
  attemptNumber: Number(row.attempt_number ?? 1),
  day: new Date(row.day as string).toISOString().slice(0, 10),
  finishedAt: row.finished_at ? new Date(row.finished_at as string) : null,
  id: Number(row.id),
  results: (row.results ?? null) as Record<string, boolean> | null,
  sheet: parseSheet(row.sheet),
  test: testOf(row),
})

/**
 * The answer sheets of one signed-in learner, rows of `exam-attempts` of kind `sheet` with their outside tests. Every
 * statement names the learner: another's sheet or test is not there. Tests an admin prepared have no learner.
 */
export class PayloadSheets {
  private readonly learnerId: number

  constructor(
    learner: ActingLearner,
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {
    this.learnerId = Number(learner.id)
  }

  private async drizzle() {
    return ((await this.payload()).db as unknown as { drizzle: Executor & { transaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> } }).drizzle
  }

  private async rows(query: unknown): Promise<Record<string, unknown>[]> {
    return (await withoutAnswers((await this.drizzle()).execute(query))).rows
  }

  private async transaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> {
    const drizzle = await this.drizzle()
    return withoutAnswers(drizzle.transaction(work))
  }

  /** This learner's sheets at this exam. */
  private own = () => sql`a."learner_id" = ${this.learnerId} AND a."exam" = ${this.exam} AND a."kind" = 'sheet'`

  async findAll(): Promise<StoredSheet[]> {
    const rows = await this.rows(sql`SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id" WHERE ${this.own()} ORDER BY a."id"`)
    return rows.map(toSheet)
  }

  async find(id: number): Promise<null | StoredSheet> {
    const [row] = await this.rows(sql`SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id" WHERE ${this.own()} AND a."id" = ${id}`)
    return row ? toSheet(row) : null
  }

  /** The test's row, locked: everything that begins a sheet or learns the key waits its turn here. */
  private async lockTest(tx: Executor, test: StartTest): Promise<null | { id: number; parts: SheetPart[] }> {
    if (!('id' in test)) {
      await tx.execute(sql`
        INSERT INTO "exam_outside_tests" ("learner_id", "exam", "name", "source", "address", "video_id", "same_as", "parts", "answer_key", "updated_at", "created_at")
        VALUES (${this.learnerId}, ${this.exam}, ${test.name}, ${test.source}, ${test.address}, ${test.videoId}, ${test.sameAs}, '[]'::jsonb, '{}'::jsonb, now(), now())
        ON CONFLICT ("learner_id", "exam", "same_as") DO NOTHING
      `)
    }
    const which = 'id' in test ? sql`"id" = ${test.id} AND ("learner_id" = ${this.learnerId} OR "learner_id" IS NULL)` : sql`"learner_id" = ${this.learnerId} AND "same_as" = ${test.sameAs}`
    const { rows } = await tx.execute(sql`SELECT "id", "parts" FROM "exam_outside_tests" WHERE ${which} AND "exam" = ${this.exam} FOR UPDATE`)
    return rows[0] ? { id: Number(rows[0].id), parts: parseParts(rows[0].parts) } : null
  }

  /**
   * Begins a sheet of these parts of a test, unless an open one of the same is there: that one goes on. Of two requests
   * at once one begins. Null when the test is not there.
   */
  async begin({ header, parts, test }: Start, { day, look, now }: { day: Day; look: SheetData['look']; now: Date }): Promise<null | { kind: 'begun' | 'open'; sheet: number }> {
    return this.transaction(async (tx) => {
      const locked = await this.lockTest(tx, test)
      if (!locked) return null
      const { rows: open } = await tx.execute(sql`
        SELECT a."id" FROM "exam_attempts" a
        WHERE ${this.own()} AND a."outside_test_id" = ${locked.id} AND a."finished_at" IS NULL AND a."sheet"->'parts' = ${JSON.stringify(parts)}::jsonb
        ORDER BY a."id" LIMIT 1
      `)
      if (open[0]) return { kind: 'open' as const, sheet: Number(open[0].id) }
      const sheet: SheetData = { filled: {}, handedInAt: null, header, look, parts, said: {}, saidAt: {}, signedAt: null, unsure: [] }
      const at = now.toISOString()
      const { rows } = await tx.execute(sql`
        INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "outside_test_id", "day", "started_at", "attempt_number", "answers", "answered_at", "sheet", "updated_at", "created_at")
        VALUES (${this.learnerId}, ${this.exam}, 'sheet', ${locked.id}, ${storedDay(day)}::timestamptz, ${at}::timestamptz, 1, '{}'::jsonb, '{}'::jsonb, ${JSON.stringify(sheet)}::jsonb, now(), now())
        RETURNING "id"
      `)
      // What the test covers is what any of its sheets did.
      const covered = [...new Set([...locked.parts, ...parts])]
      await tx.execute(sql`UPDATE "exam_outside_tests" SET "parts" = ${JSON.stringify(covered)}::jsonb, "updated_at" = now() WHERE "id" = ${locked.id} AND "learner_id" = ${this.learnerId}`)
      return { kind: 'begun' as const, sheet: Number(rows[0].id) }
    })
  }

  /** Does something with a sheet while nobody else can write it; null when it is not there. */
  private async whileLocked<T>(id: number, work: (tx: Executor, sheet: StoredSheet) => Promise<T>): Promise<null | T> {
    return this.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id" WHERE ${this.own()} AND a."id" = ${id} FOR UPDATE OF a`)
      return rows[0] ? work(tx, toSheet(rows[0])) : null
    })
  }

  /** Writes parts of the sheet's JSON over what is there; what else is there stays. */
  private async writeSheet(tx: Executor, id: number, changed: Partial<SheetData>): Promise<void> {
    await tx.execute(sql`UPDATE "exam_attempts" SET "sheet" = COALESCE("sheet", '{}'::jsonb) || ${JSON.stringify(changed)}::jsonb, "updated_at" = now() WHERE "id" = ${id}`)
  }

  private async writeMarks(tx: Executor, sheet: StoredSheet, changes: Changes<Mark>): Promise<KeptAnswers<Mark>> {
    const kept = withChanges(marksOf(sheet), changes)
    if (Object.keys(changes).length > 0) {
      const { answeredAt, answers, filled, unsure } = storedMarks(kept)
      await tx.execute(sql`
        UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(answers)}::jsonb, "answered_at" = ${JSON.stringify(answeredAt)}::jsonb, "updated_at" = now() WHERE "id" = ${sheet.id}
      `)
      await this.writeSheet(tx, sheet.id, { filled, unsure })
    }
    return kept
  }

  /** Keeps marks while the sheet is answered: null when it is not there, `closed` after the hand-in. */
  save(id: number, changes: Changes<Mark>): Promise<'closed' | KeptAnswers<Mark> | null> {
    return this.whileLocked(id, async (tx, sheet) => (sheet.sheet.handedInAt || sheet.finishedAt ? 'closed' : this.writeMarks(tx, sheet, changes)))
  }

  /** Hands a sheet in with the last marks, if it was not yet. */
  handIn(id: number, changes: Changes<Mark>, now: Date): Promise<'checking' | 'finished' | null> {
    return this.whileLocked(id, async (tx, sheet) => {
      if (sheet.finishedAt) return 'finished'
      if (!sheet.sheet.handedInAt) {
        await this.writeMarks(tx, sheet, changes)
        await this.writeSheet(tx, id, { handedInAt: now.toISOString() })
      }
      return 'checking'
    })
  }

  async sign(id: number, now: Date): Promise<boolean> {
    return (await this.whileLocked(id, async (tx, sheet) => {
      if (!sheet.sheet.signedAt && !sheet.finishedAt) await this.writeSheet(tx, id, { signedAt: now.toISOString() })
      return true
    })) === true
  }

  async setLook(id: number, look: SheetLook): Promise<boolean> {
    return (await this.whileLocked(id, async (tx) => {
      await this.writeSheet(tx, id, { look })
      return true
    })) === true
  }
}
