import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { storedDay, type Day } from '../days'
import { emptyPlan } from '../writing/letter'
import { withChanges, type AnsweredAt, type Changes, type KeptAnswers } from '../item-tasks/rules'
import { forgetTaskOf } from './forget-task'
import { beginClock, clockedPartsOf, isLocked, type ClockedPart, type Clocks } from './clock'
import { pointsOf, regrade, standingSaid, type AnswerKey, type SheetAnswers, type Statement } from './check'
import { sheetLetterOf, writtenColumn, type SheetLetter } from '../writing/letter-points'
import type { Start, StartTest } from './input'
import { letterChoices, parseLetterTasks, type LetterChoice, type LetterTaskText } from './letter-task'
import type { SheetLook } from './looks'
import type { Mark } from './pen'
import { reasonsOfWrong, type Reason } from './reasons'
import type { SourceKind } from './source'
import { marksOf, parseKey, parseParts, parseSheet, parseTestParts, statementsOf, storedMarks } from './stored'
import type { SheetPart } from './table'
import type { SheetData, SheetTest, ThrownLetter } from './types'

/** A test as the server has it, with its key: never for a page as it is. */
export interface StoredTest extends SheetTest {
  key: AnswerKey
  /** The letter tasks that were pasted for it (#260). */
  letterTasks: LetterTaskText[] | null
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
  /** The video or address its test is of, which tests of the same source share (#261). */
  source: string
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

const sheetColumns = sql`a."id", a."day", a."finished_at", a."attempt_number", a."answers", a."answered_at", a."results", a."sheet", t."same_as",
  t."id" AS "test_id", t."learner_id" AS "test_learner", t."name", t."source", t."address", t."video_id", t."parts", t."answer_key", t."letter_tasks"`

const testOf = (row: Record<string, unknown>): StoredTest => ({
  address: String(row.address),
  id: Number(row.test_id),
  key: parseKey(row.answer_key),
  letterTasks: parseLetterTasks(row.letter_tasks),
  name: String(row.name),
  parts: parseParts(row.parts),
  prepared: row.test_learner === null,
  source: row.source as SourceKind,
  ...(row.test_learner === null && parseTestParts(row.parts).unlisted ? { unlisted: true as const } : {}),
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
  source: String(row.same_as),
  test: testOf(row),
})

/**
 * The answer sheets of one signed-in learner, rows of `exam-attempts` of kind `sheet` with their outside tests. Every
 * statement names the learner: another's sheet or test is not there. Tests an admin prepared have no learner.
 */
export class PayloadSheets {
  readonly learnerId: number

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

  /** The letters of the learner's handed-in sheets (#260), by sheet. */
  async findLetters(): Promise<Map<number, SheetLetter>> {
    const rows = await this.rows(sql`SELECT "sheet_id", ${writtenColumn}, "state", "verdict", "person_points" FROM "exam_submissions"
      WHERE "learner_id" = ${this.learnerId} AND "sheet_id" IS NOT NULL AND "handed_in_at" IS NOT NULL`)
    return new Map(rows.map((row) => [Number(row.sheet_id), sheetLetterOf(row)]))
  }

  async findAll(): Promise<StoredSheet[]> {
    const rows = await this.rows(sql`SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id" WHERE ${this.own()} ORDER BY a."id"`)
    return rows.map(toSheet)
  }

  /** The tests an admin prepared for this exam that are on the list and cover something (#261). */
  async findPrepared(): Promise<StoredTest[]> {
    const rows = await this.rows(sql`
      SELECT t."id" AS "test_id", t."learner_id" AS "test_learner", t."name", t."source", t."address", t."video_id", t."parts", t."answer_key"
      FROM "exam_outside_tests" t WHERE t."learner_id" IS NULL AND t."exam" = ${this.exam} ORDER BY t."id"
    `)
    return rows.map(testOf).filter((test) => !test.unlisted && test.parts.length > 0)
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
    const { rows } = await tx.execute(sql`SELECT "id", "parts", "learner_id" FROM "exam_outside_tests" WHERE ${which} AND "exam" = ${this.exam} FOR UPDATE`)
    if (!rows[0]) return null
    const { parts, unlisted } = parseTestParts(rows[0].parts)
    // A prepared test taken from the list takes no new sheet (#261).
    return unlisted && rows[0].learner_id === null ? null : { id: Number(rows[0].id), parts }
  }

  /**
   * Begins a sheet of these parts of a test, unless an open one of the same is there: that one goes on. Of two requests
   * at once one begins. Null when the test is not there.
   */
  async begin(
    { clock, header, letter, parts, test }: Start,
    { day, look, now }: { day: Day; look: SheetData['look']; now: Date },
  ): Promise<null | { kind: 'begun' | 'open'; sheet: number }> {
    return this.transaction(async (tx) => {
      const locked = await this.lockTest(tx, test)
      if (!locked) return null
      const { rows: open } = await tx.execute(sql`
        SELECT a."id" FROM "exam_attempts" a
        WHERE ${this.own()} AND a."outside_test_id" = ${locked.id} AND a."finished_at" IS NULL AND a."sheet"->'parts' = ${JSON.stringify(parts)}::jsonb
          AND a."sheet"->'letter'->'tasks' IS NOT DISTINCT FROM ${letter ? JSON.stringify(letter) : null}::jsonb
          AND (a."sheet"->'clocks' IS NOT NULL) = ${Boolean(clock)}::boolean
        ORDER BY a."id" LIMIT 1
      `)
      if (open[0]) return { kind: 'open' as const, sheet: Number(open[0].id) }
      const sheet: SheetData = {
        ...(clock ? { clocks: {} } : {}),
        ...(letter ? { letter: { chosen: null, tasks: letter } } : {}),
        filled: {}, handedInAt: null, header, look, parts, said: {}, saidAt: {}, signedAt: null, unsure: [],
      }
      const at = now.toISOString()
      const { rows } = await tx.execute(sql`
        INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "outside_test_id", "day", "started_at", "attempt_number", "answers", "answered_at", "sheet", "updated_at", "created_at")
        VALUES (${this.learnerId}, ${this.exam}, 'sheet', ${locked.id}, ${storedDay(day)}::timestamptz, ${at}::timestamptz, 1, '{}'::jsonb, '{}'::jsonb, ${JSON.stringify(sheet)}::jsonb, now(), now())
        RETURNING "id"
      `)
      const id = Number(rows[0].id)
      if (letter) {
        // The letter is kept as every letter is (#260): a submission, which has the sheet and the task in place of an exam task.
        await tx.execute(sql`
          INSERT INTO "exam_submissions" ("learner_id", "sheet_id", "sheet_task", "round", "version", "mode", "state", "plan", "text", "revision", "updated_at", "created_at")
          VALUES (${this.learnerId}, ${id}, ${letter.length === 1 ? JSON.stringify(letter[0]) : null}::jsonb, 1, 1, 'exam', 'draft',
            ${JSON.stringify(emptyPlan())}::jsonb, '', ${crypto.randomUUID()}, now(), now())
        `)
        // A prepared test has no learner: nothing of it changes.
        await tx.execute(sql`UPDATE "exam_outside_tests" SET "letter_tasks" = ${JSON.stringify(letter)}::jsonb WHERE "id" = ${locked.id} AND "learner_id" = ${this.learnerId}`)
      }
      // What the test covers is what any of its sheets did.
      const covered = [...new Set([...locked.parts, ...parts])]
      await tx.execute(sql`UPDATE "exam_outside_tests" SET "parts" = ${JSON.stringify(covered)}::jsonb, "updated_at" = now() WHERE "id" = ${locked.id} AND "learner_id" = ${this.learnerId}`)
      return { kind: 'begun' as const, sheet: id }
    })
  }

  /** Does something with a sheet while nobody else can write it; null when it is not there. */
  private async whileLocked<T>(id: number, work: (tx: Executor, sheet: StoredSheet) => Promise<T>): Promise<null | T> {
    return this.transaction(async (tx) => {
      const sheet = await this.locked(tx, id)
      return sheet ? work(tx, sheet) : null
    })
  }

  /** The sheet, its row locked until the transaction ends. */
  private async locked(tx: Executor, id: number): Promise<null | StoredSheet> {
    const { rows } = await tx.execute(sql`SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id" WHERE ${this.own()} AND a."id" = ${id} FOR UPDATE OF a`)
    return rows[0] ? toSheet(rows[0]) : null
  }

  /** Writes parts of the sheet's JSON over what is there; what else is there stays. */
  private async writeSheet(tx: Executor, id: number, changed: Partial<SheetData>): Promise<void> {
    await tx.execute(sql`UPDATE "exam_attempts" SET "sheet" = COALESCE("sheet", '{}'::jsonb) || ${JSON.stringify(changed)}::jsonb, "updated_at" = now() WHERE "id" = ${id}`)
  }

  private async writeMarks(tx: Executor, sheet: StoredSheet, changes: Changes<Mark>): Promise<KeptAnswers<Mark>> {
    const kept = withChanges(marksOf(sheet), changes)
    if (Object.keys(changes).length > 0) {
      const { answeredAt, answers, filled, unsure, videoAt } = storedMarks(kept)
      await tx.execute(sql`
        UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(answers)}::jsonb, "answered_at" = ${JSON.stringify(answeredAt)}::jsonb, "updated_at" = now() WHERE "id" = ${sheet.id}
      `)
      await this.writeSheet(tx, sheet.id, { filled, unsure, videoAt })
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

  /** Begins the clock of a part (#260), if the sheet has clocks and the part; the clocks as they are then. */
  beginClock(id: number, part: ClockedPart, now: Date, factor: number): Promise<null | Clocks> {
    return this.whileLocked(id, async (tx, { finishedAt, sheet }) => {
      if (!sheet.clocks || finishedAt || sheet.handedInAt || !clockedPartsOf(sheet.parts, Boolean(sheet.letter)).includes(part)) return null
      const clocks = beginClock(sheet.clocks, part, now, factor)
      if (clocks !== sheet.clocks) await this.writeSheet(tx, id, { clocks })
      return clocks
    })
  }

  /**
   * Crosses the box A or B of Schreiben (#260), until the hand-in; the letter's text stays. Once the time of Schreiben is
   * over a box can still be crossed where none is, as that says what was written, but not changed.
   */
  async chooseTask(id: number, choice: LetterChoice, now: Date): Promise<boolean> {
    return (await this.whileLocked(id, async (tx, { finishedAt, sheet }) => {
      const task = sheet.letter?.tasks[letterChoices.indexOf(choice)]
      if (!sheet.letter || !task || finishedAt || sheet.handedInAt) return false
      if (sheet.letter.chosen !== null && sheet.letter.chosen !== choice && isLocked(sheet.clocks, 'schreiben', now)) return false
      const { rows } = await tx.execute(sql`
        UPDATE "exam_submissions" SET "sheet_task" = ${JSON.stringify(task)}::jsonb
        WHERE "learner_id" = ${this.learnerId} AND "sheet_id" = ${id} AND "state" = 'draft' RETURNING "id"
      `)
      if (rows.length === 0) return false
      await this.writeSheet(tx, id, { letter: { chosen: choice, tasks: sheet.letter.tasks } })
      return true
    })) === true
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

  /** Whether a finished sheet counts (#259); false where there is no such sheet. */
  async setLeftOut(id: number, leftOut: boolean): Promise<boolean> {
    return (await this.whileLocked(id, async (tx, sheet) => {
      if (!sheet.finishedAt) return false
      await this.writeSheet(tx, id, { leftOut })
      return true
    })) === true
  }

  /** Why an answer of a finished sheet was wrong, or null to take that back; false where it takes none. */
  async setReason(id: number, number: number, reason: null | Reason): Promise<boolean> {
    return (await this.whileLocked(id, async (tx, sheet) => {
      if (!sheet.finishedAt || sheet.results?.[number] !== false) return false
      const reasons = { ...sheet.sheet.reasons }
      if (reason) reasons[number] = reason
      else delete reasons[number]
      await this.writeSheet(tx, id, { reasons })
      return true
    })) === true
  }

  /**
   * Throws away a sheet that is not finished. A test of the learner's that no sheet is left of goes with it, since only
   * the thrown sheet had begun it. False when there is no such sheet; its letter where one went with it (#260).
   */
  discard(id: number): Promise<boolean | ThrownLetter> {
    return this.transaction(async (tx) => {
      const { rows: found } = await tx.execute(sql`SELECT a."outside_test_id" FROM "exam_attempts" a WHERE ${this.own()} AND a."id" = ${id}`)
      if (!found[0]) return false
      const test = Number(found[0].outside_test_id)
      // As where a sheet is begun: the test first, so that no sheet of it begins while it is removed.
      await tx.execute(sql`SELECT "id" FROM "exam_outside_tests" WHERE "id" = ${test} FOR UPDATE`)
      // The letter goes with the sheet (#260): first, as deleting the sheet would only take its number off the letter.
      const open = sql`SELECT a."id" FROM "exam_attempts" a WHERE ${this.own()} AND a."id" = ${id} AND a."finished_at" IS NULL FOR UPDATE`
      const { rows: letters } = await tx.execute(sql`DELETE FROM "exam_submissions" WHERE "learner_id" = ${this.learnerId} AND "sheet_id" IN (${open}) RETURNING "id"`)
      if ((await tx.execute(open)).rows[0]) await tx.execute(forgetTaskOf(id))
      const { rows } = await tx.execute(sql`DELETE FROM "exam_attempts" AS a WHERE ${this.own()} AND a."id" = ${id} AND a."finished_at" IS NULL RETURNING a."id"`)
      if (!rows[0]) return false
      await tx.execute(sql`
        DELETE FROM "exam_outside_tests" WHERE "id" = ${test} AND "learner_id" = ${this.learnerId}
          AND NOT EXISTS (SELECT 1 FROM "exam_attempts" WHERE "outside_test_id" = ${test})
      `)
      return letters[0] ? { account: this.learnerId, letter: Number(letters[0].id) } : true
    })
  }

  /** Keeps statements while the check goes on; `closed` before the hand-in and after the check. */
  say(id: number, changes: Changes<null | Statement>): Promise<'closed' | KeptAnswers<null | Statement> | null> {
    return this.transaction(async (tx) => {
      // The test's row first, as `settle` takes it: a check that is settling is waited for, and then its key holds.
      await tx.execute(sql`SELECT "id" FROM "exam_outside_tests" WHERE "id" = (SELECT a."outside_test_id" FROM "exam_attempts" a WHERE ${this.own()} AND a."id" = ${id}) FOR SHARE`)
      const sheet = await this.locked(tx, id)
      if (!sheet) return null
      if (!sheet.sheet.handedInAt || sheet.finishedAt) return 'closed'
      const kept = standingSaid(sheet.answers, sheet.test.key, withChanges({ answeredAt: sheet.sheet.saidAt, answers: sheet.sheet.said }, changes))
      if (Object.keys(changes).length > 0) await this.writeSheet(tx, id, { said: kept.answers, saidAt: kept.answeredAt })
      return kept
    })
  }

  /**
   * Ends a check, or corrects a finished one, with the test's key locked: `settle` gets the sheet and the other finished
   * sheets of its test, and says what the key and this sheet become. The results of every finished sheet of the test are
   * made again with that key, and every other open check of it loses what the key now contradicts, all in one
   * transaction. False when the sheet is not there, or `settle` refuses it.
   */
  settle(id: number, settle: (sheet: StoredSheet, others: StoredSheet[]) => null | Settled): Promise<boolean> {
    return this.transaction(async (tx) => {
      const { rows: found } = await tx.execute(sql`SELECT a."outside_test_id" FROM "exam_attempts" a WHERE ${this.own()} AND a."id" = ${id}`)
      if (!found[0]) return false
      const test = Number(found[0].outside_test_id)
      // Every check of this test waits here, so that two do not learn the key over each other.
      await tx.execute(sql`SELECT "id" FROM "exam_outside_tests" WHERE "id" = ${test} FOR UPDATE`)
      const { rows } = await tx.execute(sql`
        SELECT ${sheetColumns} FROM "exam_attempts" a JOIN "exam_outside_tests" t ON t."id" = a."outside_test_id"
        WHERE ${this.own()} AND a."outside_test_id" = ${test} AND (a."id" = ${id} OR a."finished_at" IS NOT NULL OR a."sheet"->>'handedInAt' IS NOT NULL) ORDER BY a."id" FOR UPDATE OF a
      `)
      const sheets = rows.map(toSheet)
      const sheet = sheets.find((each) => each.id === id)
      if (!sheet) return false
      const others = sheets.filter((each) => each.id !== id && each.finishedAt)
      const open = sheets.filter((each) => each.id !== id && !each.finishedAt)
      const settled = settle(sheet, others)
      if (!settled) return false
      const { attemptNumber, finishedAt, key, said } = settled
      // A test an admin prepared has no learner: the statement changes nothing of it.
      await tx.execute(sql`UPDATE "exam_outside_tests" SET "answer_key" = ${JSON.stringify(key)}::jsonb, "updated_at" = now() WHERE "id" = ${test} AND "learner_id" = ${this.learnerId}`)
      await tx.execute(sql`UPDATE "exam_attempts" SET "finished_at" = ${finishedAt.toISOString()}::timestamptz, "attempt_number" = ${attemptNumber} WHERE "id" = ${id}`)
      for (const each of [{ ...sheet, sheet: { ...sheet.sheet, said } }, ...others]) {
        const { points, results, said: standing } = gradeOf(each, key)
        // A question that is right now has no reason why it was wrong.
        await this.writeSheet(tx, each.id, { reasons: reasonsOfWrong(each.sheet.reasons ?? {}, results), said: standing })
        await tx.execute(sql`
          UPDATE "exam_attempts" SET "results" = ${JSON.stringify(results)}::jsonb, "hoeren_lesen" = ${points}, "updated_at" = now() WHERE "id" = ${each.id}
        `)
      }
      for (const each of open) {
        const { answeredAt: saidAt, answers: said } = standingSaid(each.answers, key, { answeredAt: each.sheet.saidAt, answers: each.sheet.said })
        await this.writeSheet(tx, each.id, { said, saidAt })
      }
      return true
    })
  }
}

/** What a check settles. */
export interface Settled {
  attemptNumber: number
  finishedAt: Date
  key: AnswerKey
  said: SheetData['said']
}

/** A sheet regraded with a key, and its points of Hören and Lesen: those only where all 45 were done. */
function gradeOf({ answers, sheet }: StoredSheet, key: AnswerKey) {
  const { results, said } = regrade(sheet.parts, answers, key, statementsOf(sheet.said))
  return { points: pointsOf(sheet.parts, results), results, said }
}
