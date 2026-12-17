import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { ExamService } from '@/features/exam/service'
import { ai as sharedAi, type AiResult, type AiService } from '@/lib/ai'
import { databaseOf } from '@/lib/ai/spending'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { Verdict } from './grade'
import { gradeLetter, GRADING_VERSION } from './grader'

/** How long a letter stays with a server that says nothing. It says something three times as often. */
const LEASE_MS = 2 * 60_000

interface Claimed {
  id: number
  learner: number
  lease: string
  task: number
  text: string
}

/**
 * Grades the letters that wait (#140), outside of any page request: a grade can take 11 minutes.
 *
 * A letter is taken with a lease, so that no two servers take the same one, and the lease is renewed while its grade is
 * on the way. A lease that has run out means that the server stopped. If the AI layer had not sent anything yet, the
 * letter waits again. Otherwise its grade may have been paid for, and only the learner decides to ask again.
 */
export class GradingRunner {
  private readonly ai: AiService
  private readonly leaseMs: number
  private readonly payload: () => Promise<Payload>

  constructor({ ai, leaseMs = LEASE_MS, payload = getPayloadClient }: { ai: AiService; leaseMs?: number; payload?: () => Promise<Payload> }) {
    this.ai = ai
    this.leaseMs = leaseMs
    this.payload = payload
  }

  /** Grades until no letter waits. Never throws; what is left over is found by the next run. */
  async work(): Promise<void> {
    try {
      await this.takeBack()
      for (let claimed = await this.claim(); claimed; claimed = await this.claim()) await this.grade(claimed)
    } catch (error) {
      console.error(`Letters could not be graded (${kindOf(error)}).`)
    }
  }

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  /** The end of a lease that begins now, by the clock of the database. */
  private get leaseEnd(): SQL {
    return sql`now() + ${this.leaseMs / 1_000} * interval '1 second'`
  }

  private async takeBack(): Promise<void> {
    const mayBePaid = sql`EXISTS (
      SELECT 1 FROM "ai_usage" WHERE "ai_usage"."learner_id" = "exam_submissions"."learner_id" AND "purpose" = 'grading'
        AND "ai_usage"."created_at" >= "claimed_at" - interval '5 seconds'
    )`
    await this.run(sql`
      UPDATE "exam_submissions" SET "updated_at" = now(),
        "state" = CASE WHEN ${mayBePaid} THEN 'failed' ELSE 'waiting' END::enum_exam_submissions_state,
        "failure" = CASE WHEN ${mayBePaid} THEN 'interrupted' END
      WHERE "state" = 'running' AND "lease_until" < now()
    `)
  }

  private async claim(): Promise<Claimed | null> {
    const lease = crypto.randomUUID()
    const [row] = await this.run(sql`
      UPDATE "exam_submissions" SET "state" = 'running', "lease" = ${lease}, "claimed_at" = now(), "lease_until" = ${this.leaseEnd}, "updated_at" = now()
      WHERE "id" = (SELECT "id" FROM "exam_submissions" WHERE "state" = 'waiting' ORDER BY "updated_at", "id" LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING "id", "learner_id", "task_id", "text"
    `)
    return row ? { id: Number(row.id), learner: Number(row.learner_id), lease, task: Number(row.task_id), text: String(row.text) } : null
  }

  private async grade(claimed: Claimed): Promise<void> {
    const renewal = setInterval(() => {
      // One that fails is made up for by the next.
      this.run(sql`UPDATE "exam_submissions" SET "lease_until" = ${this.leaseEnd} WHERE "lease" = ${claimed.lease} AND "state" = 'running'`).catch(() => {})
    }, this.leaseMs / 3)
    try {
      await this.keep(claimed, await this.verdict(claimed))
    } finally {
      clearInterval(renewal)
    }
  }

  private async verdict({ learner, task, text }: Claimed): Promise<AiResult<Verdict>> {
    // The task may have been retired since.
    const found = await new ExamService(this.payload).getTask(task)
    if (!found) return { kind: 'failed' }
    return gradeLetter(this.ai, { account: { id: learner }, task: { points: found.points, situation: found.situation ?? '' }, text })
  }

  /**
   * Stores what came of it. The lease alone decides: a grade that arrives after the lease ran out is paid for, so it is
   * still welcome, unless another server has taken the letter since.
   */
  private async keep({ id, learner, lease }: Claimed, result: AiResult<Verdict>): Promise<void> {
    const outcome =
      result.kind === 'answered'
        ? sql`"state" = 'done', "failure" = NULL, "verdict" = ${JSON.stringify(result.value)}::jsonb, "grading_version" = ${GRADING_VERSION},
            ("provider", "model") = (
              SELECT "provider", "model" FROM "ai_usage" WHERE "learner_id" = ${learner} AND "purpose" = 'grading' ORDER BY "id" DESC LIMIT 1
            )`
        : sql`"state" = 'failed', "failure" = ${result.kind}`
    const store = () => this.run(sql`UPDATE "exam_submissions" SET ${outcome}, "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease}`)
    await store().catch(store)
  }
}

/** The runner of this installation. */
export const gradingRunner = () => new GradingRunner({ ai: sharedAi() })
