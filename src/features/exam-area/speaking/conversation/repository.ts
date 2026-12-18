import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import { inTransaction } from '@/lib/payload/transaction'
import { transactionOf } from '@/lib/worter-import/conflict-lock'
import type { ConversationEnding, TurnSpeaker, TurnState } from './states'

/** A turn as it is stored. */
export interface StoredTurn {
  createdAt: Date
  failure: null | string
  id: number
  index: number
  speaker: TurnSpeaker
  spoken: boolean
  state: TurnState
  take: null | string
  text: null | string
}

/** The end of a conversation, as it is stored with its spoken answer. */
export interface StoredEnd {
  endedAt: Date | null
  ending: ConversationEnding | null
}

export const turnColumns = sql`"id", "index", "speaker", "state", "text", "failure", "spoken", "take", "created_at"`

export const toTurn = (row: Record<string, unknown>): StoredTurn => ({
  createdAt: new Date(row.created_at as string),
  failure: (row.failure as null | string) ?? null,
  id: Number(row.id),
  index: Number(row.index),
  speaker: row.speaker as TurnSpeaker,
  spoken: row.spoken === true,
  state: row.state as TurnState,
  take: (row.take as null | string) ?? null,
  text: (row.text as null | string) ?? null,
})

/** What the conversation's rules allow when a learner's turn comes in. */
export interface TurnRules {
  maxPartnerTurns: number
  seconds: number
}

export interface NewTurn {
  index: number
  /** The recording of a turn the learner said, whose transcript `text` is. */
  recording: null | number
  take: string
  text: string
}

/** `sent`: kept now or before; `partner` whether the partner is to answer it; `file` the sound that is to be removed. */
export type Kept = { file: null | string; kind: 'sent'; partner: boolean } | { kind: 'closed' | 'not-taken' | 'other-copy' }

/**
 * The turns of one signed-in learner's conversations (#155). Every statement names the learner. A turn is kept with its
 * conversation locked, so that two windows, a send repeated after a lost answer and the partner never write the same
 * place twice, and the partner's turn that follows is asked for once.
 */
export class ConversationRepository {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload>,
  ) {}

  private get learnerId(): number {
    return Number(this.learner.id)
  }

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  async turns(answer: number): Promise<StoredTurn[]> {
    const rows = await this.run(sql`SELECT ${turnColumns} FROM "exam_conversation_turns" WHERE "learner_id" = ${this.learnerId} AND "answer_id" = ${answer} ORDER BY "index"`)
    return rows.map(toTurn)
  }

  async end(answer: number): Promise<StoredEnd> {
    const [row] = await this.run(sql`SELECT "ended_at", "ending" FROM "exam_speaking_answers" WHERE "learner_id" = ${this.learnerId} AND "id" = ${answer}`)
    return { endedAt: row?.ended_at ? new Date(row.ended_at as string) : null, ending: (row?.ending as ConversationEnding | null) ?? null }
  }

  /** How many conversations of Teil 3 the learner began since the start of this day (UTC, as the AI's days). */
  async begunToday(): Promise<number> {
    const [row] = await this.run(sql`
      SELECT COUNT(*)::int AS "count" FROM "exam_speaking_answers" JOIN "exam_tasks" ON "exam_tasks"."id" = "exam_speaking_answers"."task_id"
      WHERE "exam_speaking_answers"."learner_id" = ${this.learnerId} AND "exam_tasks"."part" = 'sprechen-3'
        AND "exam_speaking_answers"."created_at" >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    `)
    return Number(row.count)
  }

  /**
   * The place of the learner's next turn, if it is theirs to speak: the conversation goes on and the partner has spoken.
   * `closed`: it is over, or not the learner's.
   */
  async nextLearnerTurn(answer: number): Promise<'closed' | 'partner' | number> {
    const [conversation] = await this.run(sql`SELECT "state", "ended_at" FROM "exam_speaking_answers" WHERE "learner_id" = ${this.learnerId} AND "id" = ${answer}`)
    if (!conversation || conversation.state !== 'draft' || conversation.ended_at) return 'closed'
    const turns = await this.turns(answer)
    const last = turns.at(-1)
    return !last || (last.speaker === 'partner' && last.state === 'done') ? turns.length : 'partner'
  }

  /** The partner opens a conversation that has no turn yet. */
  async partnerOpens(answer: number): Promise<boolean> {
    const rows = await this.run(sql`
      INSERT INTO "exam_conversation_turns" ("learner_id", "answer_id", "index", "speaker", "state", "spoken", "updated_at", "created_at")
      SELECT ${this.learnerId}::int, "id", 0, 'partner', 'waiting', false, now(), now() FROM "exam_speaking_answers"
      WHERE "learner_id" = ${this.learnerId} AND "id" = ${answer} AND "state" = 'draft' AND "ended_at" IS NULL
      ON CONFLICT ("answer_id", "index") DO NOTHING RETURNING "id"
    `)
    return rows.length > 0
  }

  /**
   * Keeps the learner's turn in its place, and the partner's turn after it, to be asked for; or ends the conversation, when
   * its time or the partner's turns are used up. The same turn sent again (its `take`) is kept once.
   */
  async send(answer: number, turn: NewTurn, rules: TurnRules): Promise<Kept> {
    const payload = await this.payload()
    return inTransaction(payload, async (req) => {
      const database = (await transactionOf(payload, req))!
      const run = async (query: SQL) => (await database.execute(query)).rows
      const [conversation] = await run(sql`
        SELECT "id", "state", "ended_at" FROM "exam_speaking_answers" WHERE "learner_id" = ${this.learnerId} AND "id" = ${answer} FOR UPDATE
      `)
      if (!conversation) return { kind: 'closed' }
      const turns = (await run(sql`SELECT ${turnColumns} FROM "exam_conversation_turns" WHERE "answer_id" = ${answer} ORDER BY "index"`)).map(toTurn)
      const there = turns.find(({ index }) => index === turn.index)
      if (there) return there.speaker === 'learner' && there.take === turn.take ? { file: null, kind: 'sent', partner: false } : { kind: 'other-copy' }
      if (conversation.state !== 'draft' || conversation.ended_at) return { kind: 'closed' }
      const last = turns.at(-1)
      if (turn.index !== turns.length || (last && (last.speaker !== 'partner' || last.state !== 'done'))) return { kind: 'other-copy' }

      let file: null | string = null
      if (turn.recording !== null) {
        // The transcript the learner confirmed by sending it: the sound goes.
        const [said] = await run(sql`
          UPDATE "exam_recordings" SET "text" = ${turn.text}, "confirmed_at" = now(), "file" = NULL, "audio_gone_at" = COALESCE("audio_gone_at", now()), "updated_at" = now()
          FROM (SELECT "id", "file" FROM "exam_recordings" WHERE "id" = ${turn.recording} AND "learner_id" = ${this.learnerId} AND "answer_id" = ${answer}
            AND "kind" = 'turn' AND "index" = ${turn.index} AND "transcription" = 'done' AND "confirmed_at" IS NULL FOR UPDATE) AS "before"
          WHERE "exam_recordings"."id" = "before"."id" RETURNING "before"."file"
        `)
        if (!said) return { kind: 'not-taken' }
        file = (said.file as null | string) ?? null
      }
      await run(sql`
        INSERT INTO "exam_conversation_turns" ("learner_id", "answer_id", "index", "speaker", "state", "text", "spoken", "take", "updated_at", "created_at")
        VALUES (${this.learnerId}, ${answer}, ${turn.index}, 'learner', 'done', ${turn.text}, ${turn.recording !== null}, ${turn.take}, now(), now())
      `)

      const partnerTurns = turns.filter(({ speaker }) => speaker === 'partner').length
      const [clock] = await run(sql`SELECT ${turns[0]?.createdAt.toISOString() ?? null}::timestamptz < now() - ${rules.seconds} * interval '1 second' AS "over"`)
      const ending: ConversationEnding | null = partnerTurns >= rules.maxPartnerTurns ? 'turns' : clock.over === true ? 'time' : null
      if (ending) {
        await run(sql`UPDATE "exam_speaking_answers" SET "ended_at" = now(), "ending" = ${ending}, "updated_at" = now() WHERE "id" = ${answer}`)
      } else {
        await run(sql`
          INSERT INTO "exam_conversation_turns" ("learner_id", "answer_id", "index", "speaker", "state", "spoken", "updated_at", "created_at")
          VALUES (${this.learnerId}, ${answer}, ${turn.index + 1}, 'partner', 'waiting', false, now(), now())
        `)
      }
      return { file, kind: 'sent', partner: ending === null }
    })
  }

  /** Asks for the partner's last turn again, once it failed. Answers whether it did. */
  async askAgain(answer: number, index: number): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_conversation_turns" SET "state" = 'waiting', "failure" = NULL, "lease" = NULL, "updated_at" = now()
      WHERE "learner_id" = ${this.learnerId} AND "answer_id" = ${answer} AND "index" = ${index} AND "speaker" = 'partner' AND "state" = 'failed'
        AND EXISTS (SELECT 1 FROM "exam_speaking_answers" WHERE "id" = ${answer} AND "state" = 'draft' AND "ended_at" IS NULL)
      RETURNING "id"
    `)
    return rows.length > 0
  }

  /**
   * Ends the conversation, if it goes on. A partner's turn that is not on its way any more goes with it: one that waits
   * would be paid for and never read, one that failed has nothing in it.
   */
  async finish(answer: number, ending: ConversationEnding): Promise<void> {
    await this.run(sql`
      WITH "ended" AS (
        UPDATE "exam_speaking_answers" SET "ended_at" = now(), "ending" = ${ending}, "updated_at" = now()
        WHERE "learner_id" = ${this.learnerId} AND "id" = ${answer} AND "state" = 'draft' AND "ended_at" IS NULL RETURNING "id"
      )
      DELETE FROM "exam_conversation_turns" WHERE "answer_id" IN (SELECT "id" FROM "ended") AND "speaker" = 'partner' AND "state" IN ('waiting', 'failed')
    `)
  }
}
