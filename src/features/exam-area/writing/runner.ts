import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { hasFeature } from '@/features/account-features/features'
import { ExamService } from '@/features/exam/service'
import { ai as sharedAi, type AiFailure, type AiResult, type AiService } from '@/lib/ai'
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
 * letter waits again. Otherwise its grade may have been paid for, and only the learner decides to ask again. A server
 * never takes back what it is grading itself, and asks whether the letter is still its own right before anything is sent.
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
        AND "ai_usage"."created_at" >= "claimed_at" - ${CLOCK_SLACK_MS / 1_000} * interval '1 second'
    )`
    await this.run(sql`
      UPDATE "exam_submissions" SET "updated_at" = now(),
        "state" = CASE WHEN ${mayBePaid} THEN 'failed' ELSE 'waiting' END::enum_exam_submissions_state,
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
      UPDATE "exam_submissions" SET "state" = 'running', "lease" = ${lease}, "claimed_at" = ${claimedAt}, "lease_until" = ${this.leaseEnd}, "updated_at" = now()
      WHERE "id" = (SELECT "id" FROM "exam_submissions" WHERE "state" = 'waiting' ORDER BY "updated_at", "id" LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING "id", "learner_id", "task_id", "text"
    `)
    return row ? { id: Number(row.id), learner: Number(row.learner_id), lease, task: Number(row.task_id), text: String(row.text) } : null
  }

  private async grade(claimed: Claimed): Promise<void> {
    atWork.add(claimed.lease)
    // One that fails is made up for by the next.
    const renewal = setInterval(() => void this.renew(claimed).catch(() => {}), this.leaseMs / 3)
    try {
      const verdict = await this.verdict(claimed)
      if (await this.keep(claimed, verdict)) await this.nameTopics(claimed, verdict)
    } finally {
      clearInterval(renewal)
      atWork.delete(claimed.lease)
    }
  }

  /** False when the letter is another server's, or nobody's, by now. */
  private async renew({ lease }: Claimed): Promise<boolean> {
    const rows = await this.run(sql`UPDATE "exam_submissions" SET "lease_until" = ${this.leaseEnd} WHERE "lease" = ${lease} AND "state" = 'running' RETURNING "id"`)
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

  private async verdict(claimed: Claimed): Promise<AiResult<Verdict>> {
    const found = await new ExamService(this.payload).getTaskWithAnswers(claimed.task, { retired: true })
    if (!found) return { kind: 'failed' }
    const { points, situation } = found.task
    return gradeLetter(this.ai, {
      account: { id: claimed.learner },
      objection: () => this.objection(claimed),
      task: { points, situation: situation ?? '' },
      text: claimed.text,
    })
  }

  /**
   * Stores what came of it. The lease alone decides: a grade that arrives after the lease ran out is paid for, so it is
   * still welcome, unless another server has taken the letter since.
   */
  private async keep({ id, learner, lease }: Claimed, result: AiResult<Verdict>): Promise<boolean> {
    const outcome =
      result.kind === 'answered'
        ? sql`"state" = 'done', "failure" = NULL, "verdict" = ${JSON.stringify(result.value)}::jsonb, "grading_version" = ${GRADING_VERSION},
            ("provider", "model") = (
              SELECT "provider", "model" FROM "ai_usage" WHERE "learner_id" = ${learner} AND "purpose" = 'grading' ORDER BY "id" DESC LIMIT 1
            )`
        : sql`"state" = 'failed', "failure" = ${result.kind}`
    const store = () =>
      this.run(sql`UPDATE "exam_submissions" SET ${outcome}, "correction_topics" = NULL, "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease} RETURNING "id"`)
    return (await store().catch(store)).length > 0
  }

  /**
   * After a grade is stored, one `explanation` request names the grammar topic of each correction (#147); the grading
   * request stays as it is. Without an answer there are no topics, and the learner may choose them. Never throws.
   */
  private async nameTopics(claimed: Claimed, result: AiResult<Verdict>): Promise<void> {
    if (result.kind !== 'answered') return
    try {
      const { corrections } = gradeOf(result.value)
      if (corrections.length === 0) return
      const payload = await this.payload()
      const topics = await nameCorrectionTopics(this.ai, {
        account: { id: claimed.learner },
        corrections,
        objection: async () => ((await this.mayUseAi(claimed.learner)) ? null : 'not-allowed'),
        topics: await findTopicChoices(payload),
      })
      if (!topics) return
      await this.run(sql`UPDATE "exam_submissions" SET "correction_topics" = ${JSON.stringify(topics)}::jsonb WHERE "id" = ${claimed.id} AND "state" = 'done'`)
      await fillMistakeTopics(payload, { learner: claimed.learner, letter: claimed.id }, topics)
    } catch (error) {
      console.error(`The grammar topics of a letter's corrections could not be named (${kindOf(error)}).`)
    }
  }

  private async mayUseAi(learner: number): Promise<boolean> {
    const user = await (await this.payload()).findByID({
      collection: 'users',
      depth: 0,
      disableErrors: true,
      id: learner,
      overrideAccess: true,
      select: { accountStatus: true, features: true },
    })
    return hasFeature(user, 'exam') && hasFeature(user, 'ai')
  }
}

/** The runner of this installation. */
export const gradingRunner = () => new GradingRunner({ ai: sharedAi() })
