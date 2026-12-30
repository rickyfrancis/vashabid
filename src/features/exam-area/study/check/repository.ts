import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { GradingFailure, StudyAttemptState } from '../../writing/states'
import type { StudyVerdict } from './verdict'

export interface StoredAttempt {
  failure: GradingFailure | null
  id: number
  sentAt: number
  state: StudyAttemptState
  text: string
  verdict: null | StudyVerdict
}

/** How many of a letter's attempts the page shows; older ones stay in the account and its download. */
const SHOWN = 10

const toAttempt = (row: Record<string, unknown>): StoredAttempt => ({
  failure: row.failure as GradingFailure | null,
  id: Number(row.id),
  sentAt: Math.round(Number(row.sent_at)),
  state: row.state as StudyAttemptState,
  text: String(row.text),
  verdict: row.verdict as null | StudyVerdict,
})

/** The checked letters of one signed-in learner. Every statement names the learner. */
export class StudyAttemptRepository {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload> = getPayloadClient,
  ) {}

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get me(): number {
    return Number(this.learner.id)
  }

  /** The latest attempts at a study letter, the latest first. */
  async find(letterKey: string): Promise<StoredAttempt[]> {
    const rows = await this.run(sql`
      SELECT "id", "state", "text", "verdict", "failure", EXTRACT(EPOCH FROM "created_at") * 1000 AS "sent_at"
      FROM "exam_study_attempts" WHERE "learner_id" = ${this.me} AND "letter_key" = ${letterKey} ORDER BY "id" DESC LIMIT ${SHOWN}
    `)
    return rows.map(toAttempt)
  }

  /**
   * Keeps a letter to be checked, or with the reason why it can't be. Sent again under the same `take`, after its answer
   * got lost, it is kept once. False when another attempt at the same study letter is still being checked.
   */
  async add({ failure, letterKey, take, text }: { failure: GradingFailure | null; letterKey: string; take: string; text: string }): Promise<boolean> {
    const rows = await this.run(sql`
      INSERT INTO "exam_study_attempts" ("learner_id", "letter_key", "state", "text", "failure", "take", "updated_at", "created_at")
      SELECT ${this.me}::int, ${letterKey}::text, ${failure ? 'failed' : 'waiting'}::enum_exam_study_attempts_state, ${text}::text, ${failure}::text, ${take}::text, now(), now()
      WHERE NOT EXISTS (
        SELECT 1 FROM "exam_study_attempts"
        WHERE "learner_id" = ${this.me} AND "letter_key" = ${letterKey} AND "state" IN ('waiting', 'running') AND "take" <> ${take}
      )
      ON CONFLICT ("learner_id", "take") DO UPDATE SET "take" = EXCLUDED."take"
      RETURNING "id"
    `)
    return rows.length > 0
  }

  /** Sends an attempt that was not checked back to be checked, or keeps the new reason why it can't be. True when it waits now. */
  async again(id: number, failure: GradingFailure | null): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_study_attempts" SET "state" = ${failure ? 'failed' : 'waiting'}, "failure" = ${failure}, "lease" = NULL, "updated_at" = now()
      WHERE "learner_id" = ${this.me} AND "id" = ${id} AND "state" = 'failed' RETURNING "id"
    `)
    return rows.length > 0 && failure === null
  }
}
