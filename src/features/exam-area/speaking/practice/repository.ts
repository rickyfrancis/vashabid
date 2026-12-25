import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import type { AudioType } from '@/features/voice-samples/audio-type'
import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import type { Heard } from '@/lib/speech'
import type { SubmissionState } from '../../writing/states'
import type { RecordingKind, TranscriptionState } from './states'

/** A spoken answer to a task, as it is stored. */
export interface SpokenAnswer {
  failure: null | string
  /** When the learner asked for feedback; null while they are at it. */
  handedInAt: Date | null
  id: number
  /** The mock exam it was given in (#151); null for practice. */
  mock: null | number
  round: number
  state: SubmissionState
  task: number
  verdict: unknown
}

/** A recording with its transcript, as it is stored. */
export interface StoredRecording {
  answer: number
  confirmedAt: Date | null
  failure: null | string
  /** Null once the sound is deleted. */
  file: null | string
  heard: Heard | null
  heardText: null | string
  id: number
  index: number
  kind: RecordingKind
  revision: null | string
  seconds: number
  sentAt: Date
  take: string
  text: null | string
  transcription: TranscriptionState
  type: AudioType
}

export interface NewRecording {
  answer: number
  bytes: number
  file: string
  index: number
  kind: RecordingKind
  seconds: number
  take: string
  type: AudioType
}

const answerColumns = sql`"id", "task_id", "mock_id", "round", "state", "verdict", "failure", "handed_in_at"`

const toAnswer = (row: Record<string, unknown>): SpokenAnswer => ({
  failure: (row.failure as null | string) ?? null,
  handedInAt: row.handed_in_at ? new Date(row.handed_in_at as string) : null,
  id: Number(row.id),
  mock: row.mock_id === null || row.mock_id === undefined ? null : Number(row.mock_id),
  round: Number(row.round),
  state: row.state as SubmissionState,
  task: Number(row.task_id),
  verdict: row.verdict ?? null,
})

const recordingColumns = sql`"id", "answer_id", "kind", "index", "type", "seconds", "sent_at", "transcription", "failure", "heard", "heard_text",
  "text", "confirmed_at", "file", "take", "revision"`

const toRecording = (row: Record<string, unknown>): StoredRecording => ({
  answer: Number(row.answer_id),
  confirmedAt: row.confirmed_at ? new Date(row.confirmed_at as string) : null,
  failure: (row.failure as null | string) ?? null,
  file: (row.file as null | string) ?? null,
  heard: (row.heard as Heard | null) ?? null,
  heardText: (row.heard_text as null | string) ?? null,
  id: Number(row.id),
  index: Number(row.index),
  kind: row.kind as RecordingKind,
  revision: (row.revision as null | string) ?? null,
  seconds: Number(row.seconds),
  sentAt: new Date(row.sent_at as string),
  take: String(row.take),
  text: (row.text as null | string) ?? null,
  transcription: row.transcription as TranscriptionState,
  type: row.type as AudioType,
})

/**
 * The spoken answers and recordings of one signed-in learner. Every statement names the learner, and each change is one
 * statement that also says from which state: two taps, two windows or a runner at the same moment never undo each other.
 */
export class SpokenAnswerRepository {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload>,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get own(): SQL {
    return sql`"learner_id" = ${Number(this.learner.id)}`
  }

  /** The answers to a task, or to all; the latest first. With a task, those of practice, or of the mock exam `mock` (#151). */
  async answers(task?: number, mock: null | number = null): Promise<SpokenAnswer[]> {
    const ofTask = task === undefined ? sql`TRUE` : sql`"task_id" = ${task} AND "mock_id" IS NOT DISTINCT FROM ${mock}::int`
    const rows = await this.run(sql`SELECT ${answerColumns} FROM "exam_speaking_answers" WHERE ${this.own} AND ${ofTask} ORDER BY "round" DESC`)
    return rows.map(toAnswer)
  }

  /** The answers given in a mock exam (#151). */
  async answersOfMock(mock: number): Promise<SpokenAnswer[]> {
    const rows = await this.run(sql`SELECT ${answerColumns} FROM "exam_speaking_answers" WHERE ${this.own} AND "mock_id" = ${mock} ORDER BY "id"`)
    return rows.map(toAnswer)
  }

  /** The tasks of a mock exam of the learner's whose written exam is closed, in the form's order; none for any other. */
  async tasksOfClosedMock(mock: number): Promise<{ id: number; part: string }[]> {
    const rows = await this.run(sql`
      SELECT "exam_tasks"."id", "exam_tasks"."part"
      FROM "exam_attempts" CROSS JOIN LATERAL jsonb_array_elements("exam_attempts"."form_tasks") WITH ORDINALITY AS "form"("task", "place")
      JOIN "exam_tasks" ON "exam_tasks"."id" = ("form"."task" ->> 'id')::int
      WHERE "exam_attempts"."id" = ${mock} AND "exam_attempts"."learner_id" = ${Number(this.learner.id)} AND "exam_attempts"."kind" = 'mock'
        AND "exam_attempts"."exam" = ${this.exam} AND "exam_tasks"."exam" = ${this.exam}
        AND "exam_attempts"."finished_at" IS NOT NULL
      ORDER BY "form"."place"
    `)
    return rows.map((row) => ({ id: Number(row.id), part: String(row.part) }))
  }

  async answer(id: number): Promise<null | SpokenAnswer> {
    const [row] = await this.run(sql`SELECT ${answerColumns} FROM "exam_speaking_answers" WHERE ${this.own} AND "id" = ${id}`)
    return row ? toAnswer(row) : null
  }

  /**
   * Begins the task (again), unless the learner is still at it. In a mock exam (`mock`, #151) a task is answered once:
   * only if it has no answer in that mock yet.
   */
  async begin(task: number, mock: null | number = null): Promise<void> {
    const busy = mock === null ? sql`"state" IN ('draft', 'waiting', 'running')` : sql`"mock_id" = ${mock}`
    await this.run(sql`
      INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "mock_id", "round", "state", "updated_at", "created_at")
      SELECT ${Number(this.learner.id)}::int, ${task}::int, ${mock}::int, COALESCE(MAX("round"), 0) + 1, 'draft', now(), now()
      FROM "exam_speaking_answers" WHERE ${this.own} AND "task_id" = ${task}
      HAVING COUNT(*) FILTER (WHERE ${busy}) = 0
      ON CONFLICT ("learner_id", "task_id", "round") DO NOTHING
    `)
  }

  /** The recordings of an answer, in the order of their steps. */
  async recordings(answer: number): Promise<StoredRecording[]> {
    const rows = await this.run(sql`SELECT ${recordingColumns} FROM "exam_recordings" WHERE ${this.own} AND "answer_id" = ${answer} ORDER BY "kind", "index"`)
    return rows.map(toRecording)
  }

  async recording(id: number): Promise<null | StoredRecording> {
    const [row] = await this.run(sql`SELECT ${recordingColumns} FROM "exam_recordings" WHERE ${this.own} AND "id" = ${id}`)
    return row ? toRecording(row) : null
  }

  /**
   * Keeps a new recording of a step, in place of the one before if that is still `replacing` (its take): a recording
   * that two requests replace at once is replaced once. Answers the id, or null when the step changed meanwhile.
   */
  async keep(recording: NewRecording, replacing: null | string): Promise<null | number> {
    const { answer, bytes, file, index, kind, seconds, take, type } = recording
    const values = sql`${Number(this.learner.id)}::int, ${answer}::int, ${kind}::enum_exam_recordings_kind, ${index}::numeric,
      ${type}::enum_exam_recordings_type, ${seconds}::numeric, ${bytes}::numeric, now(), 'waiting', ${file}::text, ${take}::text, now(), now()`
    const rows = await this.run(sql`
      INSERT INTO "exam_recordings" ("learner_id", "answer_id", "kind", "index", "type", "seconds", "bytes", "sent_at", "transcription", "file",
        "take", "updated_at", "created_at")
      VALUES (${values})
      ON CONFLICT ("answer_id", "kind", "index") DO UPDATE SET "type" = EXCLUDED."type", "seconds" = EXCLUDED."seconds", "bytes" = EXCLUDED."bytes",
        "sent_at" = now(), "transcription" = 'waiting', "failure" = NULL, "heard" = NULL, "heard_text" = NULL, "text" = NULL, "revision" = NULL,
        "file" = EXCLUDED."file", "take" = EXCLUDED."take", "lease" = NULL, "lease_until" = NULL, "audio_gone_at" = NULL, "tries" = 0, "try_after" = NULL,
        "updated_at" = now()
      WHERE "exam_recordings"."take" = ${replacing ?? ''} AND "exam_recordings"."confirmed_at" IS NULL
      RETURNING "id"
    `)
    return rows[0] ? Number(rows[0].id) : null
  }

  /** Sends a recording whose transcription failed back to the speech service. */
  async transcribeAgain(id: number): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_recordings" SET "transcription" = 'waiting', "failure" = NULL, "tries" = 0, "try_after" = NULL, "updated_at" = now()
      WHERE ${this.own} AND "id" = ${id} AND "transcription" = 'failed' RETURNING "id"
    `)
    return rows.length > 0
  }

  /**
   * Stores the learner's text of a transcript, if it has the revision that the new one builds on, or has the new one
   * already: the answer to an earlier try got lost. Only while the answer is not handed in. The first time confirms the
   * transcript, and the sound goes: answers the file that is to be removed, or false when nothing was stored.
   */
  async correct(id: number, { base, revision, text }: { base: null | string; revision: string; text: string }): Promise<false | { file: null | string }> {
    const rows = await this.run(sql`
      WITH "before" AS (
        SELECT "exam_recordings"."id", "exam_recordings"."file" FROM "exam_recordings"
        JOIN "exam_speaking_answers" ON "exam_speaking_answers"."id" = "exam_recordings"."answer_id" AND "exam_speaking_answers"."state" = 'draft'
        WHERE "exam_recordings"."learner_id" = ${Number(this.learner.id)} AND "exam_recordings"."id" = ${id} AND "exam_recordings"."kind" = 'step'
          AND "exam_recordings"."transcription" = 'done' AND "exam_recordings"."revision" IN (${base ?? revision}, ${revision})
        FOR UPDATE OF "exam_recordings"
      )
      UPDATE "exam_recordings" SET "text" = ${text}, "revision" = ${revision}, "confirmed_at" = COALESCE("confirmed_at", now()), "file" = NULL,
        "audio_gone_at" = COALESCE("audio_gone_at", now()), "updated_at" = now()
      FROM "before" WHERE "exam_recordings"."id" = "before"."id"
      RETURNING "before"."file"
    `)
    return rows[0] ? { file: (rows[0].file as null | string) ?? null } : false
  }

  /** Hands an answer in, once: only from `draft`. */
  async handIn(id: number, next: { failure: string; state: 'failed' } | { state: 'done'; verdict: unknown } | { state: 'waiting' }): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_speaking_answers" SET "state" = ${next.state}, "failure" = ${next.state === 'failed' ? next.failure : null},
        "verdict" = ${next.state === 'done' ? JSON.stringify(next.verdict) : null}::jsonb, "handed_in_at" = now(), "updated_at" = now()
      WHERE ${this.own} AND "id" = ${id} AND "state" = 'draft' RETURNING "id"
    `)
    return rows.length > 0
  }

  /** Sends an answer without a grade back to be graded, or keeps the new reason why that can't be. */
  async gradeAgain(id: number, failure: null | string): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_speaking_answers" SET "state" = ${failure ? 'failed' : 'waiting'}, "failure" = ${failure}, "lease" = NULL, "updated_at" = now()
      WHERE ${this.own} AND "id" = ${id} AND "state" = 'failed' RETURNING "id"
    `)
    return rows.length > 0 && failure === null
  }
}
