import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, storedDay } from '../days'
import type { Rehearsal } from '../rehearsal'
import { emptyPlan } from '../writing/letter'
import { isOver, withChanges, type AnsweredAt, type Changes, type GivenAnswers, type ItemResults, type KeptAnswers } from '../item-tasks/rules'
import type { FormTask, MockSection } from './rules'

/** A mock exam as it is stored. */
export interface StoredMock extends KeptAnswers {
  /** 1: the learner had never taken this form before. */
  attemptNumber: number
  day: string
  /** The deadline of the open section. */
  deadline: Date | null
  finishedAt: Date | null
  /** Null once the form is deleted. */
  form: null | number
  /**
   * The form's tasks when it began, in exam order, each with its part and how many items it had: the items are numbered
   * from these, whatever becomes of the tasks later.
   */
  formTasks: FormTask[]
  hoerenLesen: null | number
  id: number
  /** Done on the printed answer sheet: no clock, no letter here. */
  onPaper: boolean
  played: number[]
  results: ItemResults | null
  schreiben: null | number
  section: MockSection | null
  sectionStartedAt: Date | null
  sprechen: null | number
  startedAt: Date
}

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/** As for the attempts of single tasks: an error of drizzle or Postgres holds the answers, so only its kind leaves. */
async function withoutAnswers<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    const kind = kindOf(error)
    throw Object.assign(new Error(`A mock exam could not be read or written (${kind}).`), { name: kind })
  }
}

const dateOf = (value: unknown) => (value ? new Date(value as string) : null)
const numberOf = (value: unknown) => (value === null || value === undefined ? null : Number(value))

const columns = sql`"id", "form_id", "section", "section_started_at", "deadline", "started_at", "finished_at", "day", "attempt_number",
  "form_tasks", "on_paper", "played", "answers", "answered_at", "results", "hoeren_lesen", "schreiben", "sprechen"`

const toMock = (row: Record<string, unknown>): StoredMock => ({
  answeredAt: (row.answered_at ?? {}) as AnsweredAt,
  answers: (row.answers ?? {}) as GivenAnswers,
  attemptNumber: Number(row.attempt_number ?? 1),
  day: new Date(row.day as string).toISOString().slice(0, 10),
  deadline: dateOf(row.deadline),
  finishedAt: dateOf(row.finished_at),
  form: numberOf(row.form_id),
  formTasks: (row.form_tasks ?? []) as FormTask[],
  hoerenLesen: numberOf(row.hoeren_lesen),
  id: Number(row.id),
  onPaper: row.on_paper === true,
  played: (row.played ?? []) as number[],
  results: (row.results ?? null) as ItemResults | null,
  schreiben: numberOf(row.schreiben),
  section: (row.section ?? null) as MockSection | null,
  sectionStartedAt: dateOf(row.section_started_at),
  sprechen: numberOf(row.sprechen),
  startedAt: new Date(row.started_at as string),
})

/** What follows a section: the next one with its clock, or the end of the written exam with what was right. */
export type SectionEnd =
  | { at: Date; deadline: Date; kind: 'next'; section: MockSection }
  | { at: Date; grade: (answers: GivenAnswers) => { points: number; results: ItemResults }; kind: 'closed' }

/**
 * Holds a form's tasks until the mock that names them is stored: no foreign key does that for `form_tasks`. A task being
 * deleted is waited for, and one that is gone stops the mock (#185).
 */
async function holdTasks(tx: Executor, tasks: readonly FormTask[]): Promise<void> {
  const ids = [...new Set(tasks.map(({ id }) => id))]
  if (ids.length === 0) return
  const { rows } = await tx.execute(sql`SELECT "id" FROM "exam_tasks" WHERE "id" IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) FOR KEY SHARE`)
  if (rows.length < ids.length) throw new Error('A task of this exam form has just been deleted.')
}

/** A number the advisory locks of mock exams have to themselves. */
const LOCK_SPACE = 151

/**
 * The mock exams of one signed-in learner, rows of `exam-attempts` of kind `mock`. Every statement names the learner.
 * Answers and the end of a section are written with the row locked, so nothing slips in after a deadline, and of two
 * windows the answer given last stays.
 */
export class PayloadMocks {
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

  async findAll(): Promise<StoredMock[]> {
    const rows = await this.rows(sql`SELECT ${columns} FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' ORDER BY "id"`)
    return rows.map(toMock)
  }

  async find(id: number): Promise<null | StoredMock> {
    const [row] = await this.rows(sql`SELECT ${columns} FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "id" = ${id}`)
    return row ? toMock(row) : null
  }

  /**
   * Begins a mock of a form with its first section, unless one is open: then that one is the answer. Of two requests at
   * once, one begins.
   */
  async begin({ deadline, form, now, section, tasks }: { deadline: Date; form: number; now: Date; section: MockSection; tasks: readonly FormTask[] }): Promise<{ kind: 'begun' | 'open'; mock: number }> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        const open = await this.lockAndFindOpen(tx)
        if (open !== null) return { kind: 'open' as const, mock: open }
        await holdTasks(tx, tasks)
        const { rows } = await tx.execute(sql`
          INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "form_id", "section", "section_started_at", "deadline", "started_at", "day", "attempt_number",
            "form_tasks", "played", "answers", "answered_at", "updated_at", "created_at")
          SELECT ${this.learnerId}, ${this.exam}, 'mock', ${form}, ${section}, ${now.toISOString()}::timestamptz, ${deadline.toISOString()}::timestamptz,
            ${now.toISOString()}::timestamptz, ${storedDay(siteDay(now))}::timestamptz, count(*) + 1, ${JSON.stringify(tasks)}::jsonb, '[]'::jsonb,
            '{}'::jsonb, '{}'::jsonb, now(), now()
          FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "form_id" = ${form}
          RETURNING "id"
        `)
        return { kind: 'begun' as const, mock: Number(rows[0].id) }
      }),
    )
  }

  /** Takes the learner's lock of mock exams for the transaction, and names the mock that is open, if one is. */
  private async lockAndFindOpen(tx: Executor): Promise<null | number> {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${LOCK_SPACE}, ${this.learnerId})`)
    const { rows } = await tx.execute(sql`
      SELECT "id" FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "finished_at" IS NULL ORDER BY "id" LIMIT 1
    `)
    return rows[0] ? Number(rows[0].id) : null
  }

  /** Does something with the open section while nobody else can write the mock; null when it is not that section any more. */
  private async whileIn<T>(id: number, section: MockSection, work: (tx: Executor, mock: StoredMock) => Promise<T>): Promise<null | T> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          SELECT ${columns} FROM "exam_attempts"
          WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "finished_at" IS NULL AND "section" = ${section} FOR UPDATE
        `)
        return rows[0] ? work(tx, toMock(rows[0])) : null
      }),
    )
  }

  /** Keeps answers to the open section; null when it is closed, over or not there. */
  save(id: number, section: MockSection, changes: Changes, now: Date): Promise<(KeptAnswers & { deadline: Date }) | null> {
    return this.whileIn(id, section, async (tx, mock) => {
      if (isOver(mock.deadline, now)) return null
      const kept = withChanges(mock, changes)
      if (Object.keys(changes).length > 0) {
        await tx.execute(sql`
          UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(kept.answers)}::jsonb, "answered_at" = ${JSON.stringify(kept.answeredAt)}::jsonb, "updated_at" = now()
          WHERE "id" = ${id}
        `)
      }
      return { ...kept, deadline: mock.deadline! }
    })
  }

  /**
   * Ends the open section with the last changes if they are in time, and goes on to what follows: decided by `next`, which
   * gets the mock as it is now. False when the section was not open any more.
   */
  async endSection(id: number, section: MockSection, changes: Changes, now: Date, next: (mock: StoredMock) => SectionEnd): Promise<boolean> {
    const ended = await this.whileIn(id, section, async (tx, mock) => {
      const { answeredAt, answers } = isOver(mock.deadline, now) ? mock : withChanges(mock, changes)
      const end = next({ ...mock, answeredAt, answers })
      const kept = sql`"answers" = ${JSON.stringify(answers)}::jsonb, "answered_at" = ${JSON.stringify(answeredAt)}::jsonb, "updated_at" = now()`
      if (end.kind === 'next') {
        await tx.execute(sql`
          UPDATE "exam_attempts" SET ${kept}, "section" = ${end.section}, "section_started_at" = ${end.at.toISOString()}::timestamptz,
            "deadline" = ${end.deadline.toISOString()}::timestamptz
          WHERE "id" = ${id}
        `)
      } else {
        const { points, results } = end.grade(answers)
        await tx.execute(sql`
          UPDATE "exam_attempts" SET ${kept}, "section" = NULL, "deadline" = NULL, "finished_at" = ${end.at.toISOString()}::timestamptz,
            "results" = ${JSON.stringify(results)}::jsonb, "hoeren_lesen" = ${points}
          WHERE "id" = ${id}
        `)
      }
      return true
    })
    return ended === true
  }

  /**
   * Schreiben: does `work` (keeping the letter) with the row locked and only before the deadline, so the section can not
   * end while it runs and nothing is kept after it. Null when Schreiben is not open or its time is up.
   */
  whileSchreibenOpen<T>(id: number, now: Date, work: () => Promise<T>): Promise<null | T> {
    return this.whileIn(id, 'schreiben', async (_tx, mock) => (isOver(mock.deadline, now) ? null : work()))
  }

  /**
   * Schreiben: begins the letter of a task, with the row locked, so of two windows choosing at once one letter is kept,
   * and only in time. True once the mock has its letter. It does not wait for letters of other mocks or of practice.
   */
  async beginLetter(id: number, task: number, now: Date, revision: string): Promise<boolean> {
    const done = await this.whileIn(id, 'schreiben', async (tx, mock) => {
      const { rows } = await tx.execute(sql`SELECT "id" FROM "exam_submissions" WHERE "learner_id" = ${this.learnerId} AND "mock_id" = ${id} LIMIT 1`)
      if (rows[0]) return true
      if (isOver(mock.deadline, now)) return false
      await tx.execute(sql`
        INSERT INTO "exam_submissions" ("learner_id", "task_id", "mock_id", "round", "version", "mode", "state", "plan", "text", "revision", "updated_at", "created_at")
        SELECT ${this.learnerId}, ${task}, ${id}, COALESCE(MAX("round"), 0) + 1, 1, 'exam', 'draft', ${JSON.stringify(emptyPlan())}::jsonb, '', ${revision}, now(), now()
        FROM "exam_submissions" WHERE "learner_id" = ${this.learnerId} AND "task_id" = ${task}
      `)
      return true
    })
    return done === true
  }

  /** Hören: the recording of a task has begun to play, if it had not before. */
  async markPlayed(id: number, task: number): Promise<void> {
    await this.rows(sql`
      UPDATE "exam_attempts" SET "played" = "played" || ${JSON.stringify([task])}::jsonb, "updated_at" = now()
      WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "section" = 'hoeren' AND "finished_at" IS NULL
        AND NOT "played" @> ${JSON.stringify([task])}::jsonb
    `)
  }

  /**
   * The marks of a printed answer sheet, typed in: a closed mock done on paper, scored as one on screen. Not while a mock
   * is open: its result would show the key (#151, fix 1).
   */
  async typeSheet({ answers, form, now, points, results, tasks }: { answers: GivenAnswers; form: number; now: Date; points: number; results: ItemResults; tasks: readonly FormTask[] }): Promise<{ kind: 'open' | 'typed'; mock: number }> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        // The number of the attempt is counted as for a mock on screen, under the same lock.
        const open = await this.lockAndFindOpen(tx)
        if (open !== null) return { kind: 'open' as const, mock: open }
        const at = now.toISOString()
        await holdTasks(tx, tasks)
        const answeredAt = Object.fromEntries(Object.keys(answers).map((number) => [number, now.getTime()]))
        const { rows } = await tx.execute(sql`
          INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "form_id", "on_paper", "started_at", "finished_at", "day", "attempt_number", "form_tasks",
            "played", "answers", "answered_at", "results", "hoeren_lesen", "updated_at", "created_at")
          SELECT ${this.learnerId}, ${this.exam}, 'mock', ${form}, true, ${at}::timestamptz, ${at}::timestamptz, ${storedDay(siteDay(now))}::timestamptz, count(*) + 1,
            ${JSON.stringify(tasks)}::jsonb, '[]'::jsonb, ${JSON.stringify(answers)}::jsonb, ${JSON.stringify(answeredAt)}::jsonb,
            ${JSON.stringify(results)}::jsonb, ${points}, now(), now()
          FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "form_id" = ${form}
          RETURNING "id"
        `)
        return { kind: 'typed' as const, mock: Number(rows[0].id) }
      }),
    )
  }

  /** Points of Schreiben or Sprechen, typed in after the written exam; null takes them back. */
  async typePoints(id: number, area: 'schreiben' | 'sprechen', points: null | number): Promise<void> {
    const column = area === 'schreiben' ? sql`"schreiben"` : sql`"sprechen"`
    await this.rows(sql`
      UPDATE "exam_attempts" SET ${column} = ${points}, "updated_at" = now()
      WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'mock' AND "finished_at" IS NOT NULL
    `)
  }
}

/** The mocks as they will be once the time that ran out has ended their sections: kept in the rehearsal only (#221). */
export class RehearsedMocks extends PayloadMocks {
  constructor(
    private readonly rehearsal: Rehearsal,
    learner: ActingLearner,
    payload?: () => Promise<Payload>,
  ) {
    super(learner, payload)
  }

  private asRehearsed = (mock: StoredMock): StoredMock => ({ ...mock, ...this.rehearsal.mocks.get(mock.id) })

  override async findAll(): Promise<StoredMock[]> {
    return (await super.findAll()).map(this.asRehearsed)
  }

  override async find(id: number): Promise<null | StoredMock> {
    const found = await super.find(id)
    return found && this.asRehearsed(found)
  }

  override async endSection(id: number, section: MockSection, changes: Changes, now: Date, next: (mock: StoredMock) => SectionEnd): Promise<boolean> {
    const mock = await this.find(id)
    if (!mock || mock.finishedAt || mock.section !== section) return false
    const { answeredAt, answers } = isOver(mock.deadline, now) ? mock : withChanges(mock, changes)
    const end = next({ ...mock, answeredAt, answers })
    const before = this.rehearsal.mocks.get(id)
    if (end.kind === 'next') {
      this.rehearsal.mocks.set(id, { ...before, answeredAt, answers, deadline: end.deadline, section: end.section, sectionStartedAt: end.at })
    } else {
      const { points, results } = end.grade(answers)
      this.rehearsal.mocks.set(id, { ...before, answeredAt, answers, deadline: null, finishedAt: end.at, hoerenLesen: points, results, section: null })
    }
    return true
  }
}
