import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { hasFeature, hasExam } from '@/features/account-features/features'
import { ExamService } from '@/features/exam/service'
import { ai as sharedAi, type AiFailure, type AiRequest, type AiResult, type AiService, type Purpose } from '@/lib/ai'
import { databaseOf } from '@/lib/ai/spending'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { oncePerProcess } from '@/lib/rate-limit'
import { fillMistakeTopics } from '@/features/learning/mistake-cards'
import { nameCorrectionTopics } from './correction-topics'
import { gradeOf, type Verdict } from './grade'
import { gradeLetter, GRADING_VERSION } from './grader'
import { findTopicChoices } from './repository'

/** How long a letter stays with a server that says nothing. It says something three times as often. */
const LEASE_MS = 2 * 60_000
/** How far the clock of a server may go back between taking a letter and asking the AI layer, which uses the same clock. */
const CLOCK_SLACK_MS = 10_000

/** The leases of the letters that this server is grading, whichever copy of this module does. */
const atWork = oncePerProcess('letters-being-graded', () => new Set<string>())

export interface Claimed {
  id: number
  learner: number
  lease: string
  /** Null for the letter of an answer sheet (#260), which has no exam task, and for work of a table without one (`withoutTask`). */
  task: null | number
}

/**
 * One kind of work that is graded the same way: its table, which has the columns of `exam-submissions` that grading uses
 * (`state`, `lease`, `claimed_at`, `lease_until`, `verdict`, `failure`, `provider`, `model`, `grading_version`), and what
 * the AI is asked about one piece of it.
 */
export interface GradingDesk {
  /** What else a new grade empties: what was made of the one before. */
  cleared?: SQL
  /** After a grade is stored. Never throws. */
  graded?(claimed: Claimed, value: unknown, work: { ai: AiService; mayUseAi: () => Promise<boolean>; payload: () => Promise<Payload> }): Promise<void>
  /** For the log. */
  name: string
  /** What the AI is asked for: `grading`, unless said otherwise. */
  purpose?: Extract<Purpose, 'grading' | 'handwriting'>
  table: string
  version: string
  /** The table has no `task_id`: its work is not about an exam task (#264). */
  withoutTask?: boolean
  verdict(claimed: Claimed, work: { ai: AiService; objection: AiRequest['objection']; payload: () => Promise<Payload> }): Promise<AiResult<unknown>>
}

/** Letters (#140). */
export const letterDesk: GradingDesk = {
  name: 'Letters',
  table: 'exam_submissions',
  version: GRADING_VERSION,
  async verdict({ id, task }, { ai, objection, payload }) {
    const { rows } = await databaseOf(await payload()).execute(sql`SELECT "text", "sheet_task" FROM "exam_submissions" WHERE "id" = ${id}`)
    const [row] = rows as { sheet_task: null | { points: string[]; situation: string }; text: null | string }[]
    // The letter of a sheet (#260) is graded by the task that was pasted for it.
    const found = task === null ? row?.sheet_task : (await new ExamService(payload).getTaskWithAnswers(task, { retired: true }))?.task
    if (!found || !row) return { kind: 'failed' }
    return gradeLetter(ai, { account: { id: 0 }, objection, task: { points: found.points, situation: found.situation ?? '' }, text: String(row.text) })
  },
  cleared: sql`"correction_topics" = NULL,`,
  /**
   * One `explanation` request names the grammar topic of each correction (#147); the grading request stays as it is.
   * Without an answer there are no topics, and the learner may choose them.
   */
  async graded(claimed, value, { ai, mayUseAi, payload }) {
    try {
      const { corrections } = gradeOf(value as Verdict)
      if (corrections.length === 0) return
      const topics = await nameCorrectionTopics(ai, {
        account: { id: claimed.learner },
        corrections,
        objection: async () => ((await mayUseAi()) ? null : 'not-allowed'),
        topics: await findTopicChoices(await payload()),
      })
      if (!topics) return
      await databaseOf(await payload()).execute(
        sql`UPDATE "exam_submissions" SET "correction_topics" = ${JSON.stringify(topics)}::jsonb WHERE "id" = ${claimed.id} AND "state" = 'done'`,
      )
      await fillMistakeTopics(await payload(), { learner: claimed.learner, letter: claimed.id }, topics)
    } catch (error) {
      console.error(`The grammar topics of a letter's corrections could not be named (${kindOf(error)}).`)
    }
  },
}

/**
 * Grades the letters that wait (#140), outside of any page request: a grade can take 11 minutes.
 *
 * A letter is taken with a lease, so that no two servers take the same one, and the lease is renewed while its grade is
 * on the way. A lease that has run out means that the server stopped. If the AI layer had not sent anything yet, the
 * letter waits again. Otherwise its grade may have been paid for, and only the learner decides to ask again. A server
 * never takes back what it is grading itself, and asks whether the letter is still its own right before anything is sent.
 */
export class GradingRunner {
  private readonly ai: AiService
  private readonly desk: GradingDesk
  private readonly leaseMs: number
  private readonly payload: () => Promise<Payload>

  constructor({
    ai,
    desk = letterDesk,
    leaseMs = LEASE_MS,
    payload = getPayloadClient,
  }: { ai: AiService; desk?: GradingDesk; leaseMs?: number; payload?: () => Promise<Payload> }) {
    this.ai = ai
    this.desk = desk
    this.leaseMs = leaseMs
    this.payload = payload
  }

  private get table(): SQL {
    return sql`${sql.identifier(this.desk.table)}`
  }

  /** Grades until no letter waits. Never throws; what is left over is found by the next run. */
  async work(): Promise<void> {
    try {
      await this.takeBack()
      for (let claimed = await this.claim(); claimed; claimed = await this.claim()) await this.grade(claimed)
    } catch (error) {
      console.error(`${this.desk.name} could not be graded (${kindOf(error)}).`)
    }
  }

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get purpose(): Purpose {
    return this.desk.purpose ?? 'grading'
  }

  /** How the AI layer books what was paid for a piece of work: its table and id. */
  private workOf(id: number): string {
    return `${this.desk.table}:${id}`
  }

  /** The end of a lease that begins now, by the clock of the database. */
  private get leaseEnd(): SQL {
    return sql`now() + ${this.leaseMs / 1_000} * interval '1 second'`
  }

  private async takeBack(): Promise<void> {
    // Booked for this work; a booking without one is older than the key (fix 1 of #149), and may be anybody's.
    const mayBePaid = sql`EXISTS (
      SELECT 1 FROM "ai_usage" WHERE "ai_usage"."learner_id" = ${this.table}."learner_id" AND "purpose" = ${this.purpose}
        AND ("ai_usage"."work" = ${this.desk.table + ':'} || ${this.table}."id" OR "ai_usage"."work" IS NULL)
        AND "ai_usage"."created_at" >= "claimed_at" - ${CLOCK_SLACK_MS / 1_000} * interval '1 second'
    )`
    await this.run(sql`
      UPDATE ${this.table} SET "updated_at" = now(),
        "state" = CASE WHEN ${mayBePaid} THEN 'failed' ELSE 'waiting' END::${sql.identifier(`enum_${this.desk.table}_state`)},
        "failure" = CASE WHEN ${mayBePaid} THEN 'interrupted' END,
        -- Waiting: nobody's, so the server that had it stores nothing over it. Failed: still its, as a grade it was
        -- paid for belongs to the letter. The learner's asking again makes it nobody's (gradeAgain).
        "lease" = CASE WHEN ${mayBePaid} THEN "lease" END
      WHERE "state" = 'running' AND "lease_until" < now() AND NOT "lease" = ANY(${sql.param([...atWork])}::text[])
    `)
  }

  private async claim(): Promise<Claimed | null> {
    const lease = crypto.randomUUID()
    // By the clock of this server, as the AI layer's books are, which it is compared with.
    const claimedAt = new Date().toISOString()
    const [row] = await this.run(sql`
      UPDATE ${this.table} SET "state" = 'running', "lease" = ${lease}, "claimed_at" = ${claimedAt}, "lease_until" = ${this.leaseEnd}, "updated_at" = now()
      WHERE "id" = (SELECT "id" FROM ${this.table} WHERE "state" = 'waiting' ORDER BY "updated_at", "id" LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING "id", "learner_id", ${this.desk.withoutTask ? sql`NULL::int` : sql`"task_id"`} AS "task_id"
    `)
    return row ? { id: Number(row.id), learner: Number(row.learner_id), lease, task: row.task_id === null ? null : Number(row.task_id) } : null
  }

  private async grade(claimed: Claimed): Promise<void> {
    atWork.add(claimed.lease)
    // One that fails is made up for by the next.
    const renewal = setInterval(() => void this.renew(claimed).catch(() => {}), this.leaseMs / 3)
    try {
      const verdict = await this.verdict(claimed)
      if ((await this.keep(claimed, verdict)) && verdict.kind === 'answered') {
        await this.desk.graded?.(claimed, verdict.value, { ai: this.ai, mayUseAi: () => this.mayUseAi(claimed.learner), payload: this.payload })
      }
    } finally {
      clearInterval(renewal)
      atWork.delete(claimed.lease)
    }
  }

  /** False when the letter is another server's, or nobody's, by now. */
  private async renew({ lease }: Claimed): Promise<boolean> {
    const rows = await this.run(sql`UPDATE ${this.table} SET "lease_until" = ${this.leaseEnd} WHERE "lease" = ${lease} AND "state" = 'running' RETURNING "id"`)
    return rows.length > 0
  }

  /**
   * Why the letter should not be sent after all. Asked after the cost was reserved, which can wait for a lock: meanwhile
   * the lease may have gone, or a feature. The AI layer asks for the agreement itself.
   */
  private async objection(claimed: Claimed): Promise<AiFailure | null> {
    if (!(await this.renew(claimed))) return 'failed'
    return (await this.mayUseAi(claimed.learner)) ? null : 'not-allowed'
  }

  private async verdict(claimed: Claimed): Promise<AiResult<unknown>> {
    // The account is always the one whose work it is.
    const ai = {
      structured: (request: Parameters<AiService['structured']>[0]) => this.ai.structured({ ...request, account: { id: claimed.learner }, work: this.workOf(claimed.id) }),
    } as AiService
    return this.desk.verdict(claimed, { ai, objection: () => this.objection(claimed), payload: this.payload })
  }

  /**
   * Stores what came of it. The lease alone decides: a grade that arrives after the lease ran out is paid for, so it is
   * still welcome, unless another server has taken the letter since.
   */
  private async keep({ id, learner, lease }: Claimed, result: AiResult<unknown>): Promise<boolean> {
    const outcome =
      result.kind === 'answered'
        ? sql`"state" = 'done', "failure" = NULL, "verdict" = ${JSON.stringify(result.value)}::jsonb, "grading_version" = ${this.desk.version},
            ("provider", "model") = (
              SELECT "provider", "model" FROM "ai_usage" WHERE "learner_id" = ${learner} AND "purpose" = ${this.purpose} AND "work" = ${this.workOf(id)}
              ORDER BY "id" DESC LIMIT 1
            )`
        : sql`"state" = 'failed', "failure" = ${result.kind}`
    const store = () =>
      this.run(sql`UPDATE ${this.table} SET ${outcome}, ${this.desk.cleared ?? sql``} "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease} RETURNING "id"`)
    return (await store().catch(store)).length > 0
  }

  private async mayUseAi(learner: number): Promise<boolean> {
    const user = await (await this.payload()).findByID({
      collection: 'users',
      depth: 0,
      disableErrors: true,
      id: learner,
      overrideAccess: true,
      select: { accountStatus: true, exams: true, features: true },
    })
    return hasExam(user, 'dtz-b1') && hasFeature(user, 'ai')
  }
}

/** The runner of this installation for letters, or for another desk. */
export const gradingRunner = (desk: GradingDesk = letterDesk) => new GradingRunner({ ai: sharedAi(), desk })
