import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { practicePool, type ExamTopic } from '@/features/exam/parts'
import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { Rehearsal } from '../rehearsal'
import type { TopicChoice } from './correction-topics'
import type { StoredPersonPoints } from './person/points'
import type { StoredVerdict } from './grade'
import type { Letter } from './letter'
import type { GradingFailure, SubmissionMode, SubmissionState } from './states'
import type { SentLetter } from './types'

/** One version of a letter, as it is stored. */
export interface Submission extends Letter {
  /** The grammar topic of each correction of its grade (#147); null until the AI was asked, or when it gave no answer. */
  correctionTopics: (null | number)[] | null
  failure: GradingFailure | null
  id: number
  /** The mock exam it was written in (#151); null for practice. */
  mock: null | number
  mode: SubmissionMode
  /** A person's points (#157), or null. */
  personPoints: null | StoredPersonPoints
  revision: string
  round: number
  /** When it was last changed. */
  savedAt: number
  /** Since it was begun. */
  secondsOld: number
  /** The answer sheet it was written on (#260); null for every other letter. */
  sheet: null | number
  /** The task that was pasted for it, in place of an exam task; null until a box is crossed. */
  sheetTask: null | { points: string[]; situation: string }
  state: SubmissionState
  /** 0 for the letter of a sheet, which has no exam task. */
  task: number
  verdict: null | StoredVerdict
  version: 1 | 2
}

/** What becomes of a letter when it is handed in. */
export type HandedIn = { failure: GradingFailure; state: 'failed' } | { state: 'done'; verdict: StoredVerdict } | { state: 'waiting' }

const columns = sql`"id", "task_id", "mock_id", "sheet_id", "sheet_task", "round", "version", "mode", "state", "plan", "text", "verdict", "correction_topics", "failure", "revision", "person_points",
  EXTRACT(EPOCH FROM now() - "created_at")::int AS "seconds_old", EXTRACT(EPOCH FROM "updated_at") * 1000 AS "saved_at"`

const toSubmission = (row: Record<string, unknown>): Submission => ({
  correctionTopics: Array.isArray(row.correction_topics) ? row.correction_topics.map((topic) => (Number.isInteger(topic) ? Number(topic) : null)) : null,
  failure: row.failure as GradingFailure | null,
  id: Number(row.id),
  mock: row.mock_id === null || row.mock_id === undefined ? null : Number(row.mock_id),
  mode: row.mode as SubmissionMode,
  personPoints: (row.person_points as null | StoredPersonPoints) ?? null,
  plan: row.plan as Letter['plan'],
  revision: String(row.revision),
  round: Number(row.round),
  savedAt: Math.round(Number(row.saved_at)),
  secondsOld: Number(row.seconds_old),
  sheet: row.sheet_id === null || row.sheet_id === undefined ? null : Number(row.sheet_id),
  sheetTask: (row.sheet_task as Submission['sheetTask']) ?? null,
  state: row.state as SubmissionState,
  task: Number(row.task_id ?? 0),
  text: String(row.text ?? ''),
  verdict: row.verdict as null | StoredVerdict,
  version: Number(row.version) === 2 ? 2 : 1,
})

/**
 * The letters of one signed-in learner. Every statement names the learner, and each change is one statement that also
 * says from which state: two taps, two windows or the grading runner at the same moment never undo each other.
 */
export class SubmissionRepository {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload> = getPayloadClient,
  ) {}

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get own(): SQL {
    return sql`"learner_id" = ${Number(this.learner.id)}`
  }

  /** All letters, or those of one task; the latest first. */
  async find(task?: number): Promise<Submission[]> {
    const ofTask = task === undefined ? sql`"task_id" IS NOT NULL` : sql`"task_id" = ${task}`
    const rows = await this.run(sql`SELECT ${columns} FROM "exam_submissions" WHERE ${this.own} AND ${ofTask} ORDER BY "round" DESC, "version" DESC`)
    return rows.map(toSubmission)
  }

  async findOne(id: number): Promise<null | Submission> {
    const [row] = await this.run(sql`SELECT ${columns} FROM "exam_submissions" WHERE ${this.own} AND "id" = ${id}`)
    return row ? toSubmission(row) : null
  }

  /** The letter written in a mock exam (#151), if there is one. */
  async findOfMock(mock: number): Promise<null | Submission> {
    const [row] = await this.run(sql`SELECT ${columns} FROM "exam_submissions" WHERE ${this.own} AND "mock_id" = ${mock} ORDER BY "id" LIMIT 1`)
    return row ? toSubmission(row) : null
  }

  /** The letter written on an answer sheet (#260), if there is one. */
  async findOfSheet(sheet: number): Promise<null | Submission> {
    const [row] = await this.run(sql`SELECT ${columns} FROM "exam_submissions" WHERE ${this.own} AND "sheet_id" = ${sheet} ORDER BY "id" LIMIT 1`)
    return row ? toSubmission(row) : null
  }

  /** Begins the task (again) for practice, unless the learner is still at it. A mock begins its letter itself (#151). */
  async begin(task: number, mode: SubmissionMode, { plan, text }: Letter, revision: string): Promise<void> {
    await this.run(sql`
      INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "updated_at", "created_at")
      SELECT ${Number(this.learner.id)}::int, ${task}::int, COALESCE(MAX("round"), 0) + 1, 1, ${mode}::enum_exam_submissions_mode, 'draft',
        ${JSON.stringify(plan)}::jsonb, ${text}::text, ${revision}::text, now(), now()
      FROM "exam_submissions" WHERE ${this.own} AND "task_id" = ${task}
      HAVING COUNT(*) FILTER (WHERE "state" IN ('draft', 'waiting', 'running') AND "mock_id" IS NULL) = 0
      ON CONFLICT ("learner_id", "task_id", "round", "version") DO NOTHING
    `)
  }

  /** Begins the second version with what the first one says, once the first has been dealt with. */
  async beginSecond(task: number, revision: string): Promise<void> {
    await this.run(sql`
      INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "updated_at", "created_at")
      SELECT "learner_id", "task_id", "round", 2, 'practice', 'draft', "plan", "text", ${revision}::text, now(), now()
      FROM "exam_submissions" WHERE "id" = (
        SELECT "id" FROM "exam_submissions" WHERE ${this.own} AND "task_id" = ${task} AND "version" = 1 ORDER BY "round" DESC LIMIT 1
      ) AND "state" IN ('done', 'failed') AND "mock_id" IS NULL
      ON CONFLICT ("learner_id", "task_id", "round", "version") DO NOTHING
    `)
  }

  /**
   * Stores a draft, if it still is one and has the revision that the new one builds on, or has the new one already: the
   * answer to an earlier try got lost. A save that arrives late therefore changes nothing. `mock`: the mock exam whose
   * letter it must be; practice (null) never writes the letter of a mock, whose deadline only the mock holds (#151).
   * `sheet`: the same for the letter of an answer sheet (#260).
   */
  async save({ base, id, letter: { plan, text }, revision }: SentLetter, handedIn?: HandedIn, mock: null | number = null, sheet: null | number = null): Promise<boolean> {
    const state = handedIn?.state ?? 'draft'
    const verdict = handedIn?.state === 'done' ? JSON.stringify(handedIn.verdict) : null
    const rows = await this.run(sql`
      UPDATE "exam_submissions" SET "plan" = ${JSON.stringify(plan)}::jsonb, "text" = ${text}, "revision" = ${revision}, "updated_at" = now(),
        "state" = ${state}, "verdict" = ${verdict}::jsonb, "failure" = ${handedIn?.state === 'failed' ? handedIn.failure : null},
        "handed_in_at" = ${handedIn ? sql`now()` : sql`NULL`}
      WHERE ${this.own} AND "id" = ${id} AND "state" = 'draft' AND "revision" IN (${base}, ${revision}) AND "mock_id" IS NOT DISTINCT FROM ${mock}::int
        AND "sheet_id" IS NOT DISTINCT FROM ${sheet}::int
      RETURNING "id"
    `)
    return rows.length > 0
  }

  /**
   * Keeps a person's points for a practice letter that is handed in, in place of any before; a mock's letter has the
   * mock's result (#151). The letter's date stays (review 1): it
   * says when it was written, and orders the tasks; the points have their own.
   */
  async enterPoints(id: number, points: StoredPersonPoints): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_submissions" SET "person_points" = ${JSON.stringify(points)}::jsonb
      WHERE ${this.own} AND "id" = ${id} AND "state" IN ('done', 'failed') AND "mock_id" IS NULL RETURNING "id"
    `)
    return rows.length > 0
  }

  /** Sends a letter without a grade back to be graded, or keeps the new reason why that can't be. */
  async gradeAgain(id: number, failure: GradingFailure | null): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_submissions" SET "state" = ${failure ? 'failed' : 'waiting'}, "failure" = ${failure}, "lease" = NULL, "updated_at" = now()
      WHERE ${this.own} AND "id" = ${id} AND "state" = 'failed' RETURNING "id"
    `)
    return rows.length > 0 && failure === null
  }
}

/** The letters as they will be once handed in: `save` writes into the rehearsal, not the database (#221). */
export class RehearsedSubmissions extends SubmissionRepository {
  constructor(
    private readonly rehearsal: Rehearsal,
    learner: ActingLearner,
    payload?: () => Promise<Payload>,
  ) {
    super(learner, payload)
  }

  private asRehearsed = (letter: Submission): Submission => ({ ...letter, ...this.rehearsal.letters.get(letter.id) })

  override async find(task?: number): Promise<Submission[]> {
    return (await super.find(task)).map(this.asRehearsed)
  }

  override async findOne(id: number): Promise<null | Submission> {
    const found = await super.findOne(id)
    return found && this.asRehearsed(found)
  }

  override async findOfMock(mock: number): Promise<null | Submission> {
    const found = await super.findOfMock(mock)
    return found && this.asRehearsed(found)
  }

  override async save({ id, letter: { plan, text }, revision }: SentLetter, handedIn?: HandedIn): Promise<boolean> {
    if ((await this.findOne(id))?.state !== 'draft') return false
    const verdict = handedIn?.state === 'done' ? handedIn.verdict : null
    const failure = handedIn?.state === 'failed' ? handedIn.failure : null
    this.rehearsal.letters.set(id, { failure, plan, revision, savedAt: Date.now(), state: handedIn?.state ?? 'draft', text, verdict: verdict as Submission['verdict'] })
    return true
  }
}

export interface ListedLetterTask {
  id: number
  isRetired: boolean
  topic: ExamTopic
  topicIdea: null | string
}

/** The letter tasks for practice: published, and not in a practice exam. The retired ones are for who has begun them. */
export async function findLetterTasks(payload: Payload, exam: ExamKey = 'dtz-b1'): Promise<ListedLetterTask[]> {
  const { docs } = await payload.find({
    collection: 'exam-tasks',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { lifecycleStatus: true, topic: true, topicIdea: true },
    sort: 'id',
    where: {
      and: [
        { exam: { equals: exam } },
        { part: { equals: 'schreiben' } },
        { pool: { equals: practicePool } },
        { _status: { equals: 'published' } },
      ],
    },
  })
  return docs.map(({ id, lifecycleStatus, topic, topicIdea }) => ({ id, isRetired: lifecycleStatus !== 'active', topic, topicIdea: topicIdea ?? null }))
}

/**
 * Where the idea for a letter task's topic came from (#282). Read apart from the task: only letter practice shows it,
 * so a mock exam is never given it.
 */
export async function findTopicIdea(payload: Payload, id: number): Promise<null | string> {
  const { docs } = await payload.find({ collection: 'exam-tasks', depth: 0, limit: 1, overrideAccess: true, pagination: false, select: { topicIdea: true }, where: { id: { equals: id } } })
  return docs[0]?.topicIdea ?? null
}

/** The published and not retired A2 and B1 grammar topics, in the grammar path's order: what a correction of a letter can be about (#147). */
export async function findTopicChoices(payload: Payload): Promise<TopicChoice[]> {
  const { docs } = await payload.find({
    collection: 'grammar-topics',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { cefrLevel: true, name: true, slug: true },
    sort: ['order', 'id'],
    where: { and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }, { cefrLevel: { in: ['A2', 'B1'] } }] },
  })
  return docs.map(({ cefrLevel, id, name, slug }) => ({ id, key: slug, level: cefrLevel, name }))
}
