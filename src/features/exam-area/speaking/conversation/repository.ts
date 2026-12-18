import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import { inTransaction } from '@/lib/payload/transaction'
import { transactionOf } from '@/lib/worter-import/conflict-lock'
import { lastingPartnerFailures, type ConversationEnding, type TurnSpeaker, type TurnState } from './states'

/** A turn as it is stored. */
export interface StoredTurn {
  /** How often the learner asked again for this partner's turn. */
  askedAgain: number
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

export const turnColumns = sql`"id", "index", "speaker", "state", "text", "failure", "spoken", "take", "asked_again", "created_at"`

export const toTurn = (row: Record<string, unknown>): StoredTurn => ({
  askedAgain: Number(row.asked_again ?? 0),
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

/** What the conversation's rules allow: see `rules.ts`. */
export interface TurnRules {
  maxAsksAgain: number
  maxPartnerTurns: number
  seconds: number
}

/** The requests for the partner's turns so far: each turn, and each time it was asked for again. */
export const partnerRequestsOf = (turns: StoredTurn[]) =>
  turns.filter(({ speaker }) => speaker === 'partner').reduce((sum, { askedAgain }) => sum + 1 + askedAgain, 0)

/** Whether the conversation of `answer` (an SQL reference to its id) has gone on for longer than `seconds`. */
export const overdue = (answer: SQL, seconds: number) =>
  sql`(SELECT MIN("created_at") FROM "exam_conversation_turns" WHERE "answer_id" = ${answer}) < now() - ${seconds} * interval '1 second'`

type Run = (query: SQL) => Promise<Record<string, unknown>[]>
type Locked = Record<string, unknown> & { ended_at?: unknown; state?: unknown }

export interface NewTurn {
  index: number
  /** The recording of a turn the learner said, whose transcript `text` is. */
  recording: null | number
  take: string
  text: string
}

/** `sent`: kept now or before; `partner` whether the partner is to answer it; `files` the sound that is to be removed. */
export type Kept = { files: string[]; kind: 'sent'; partner: boolean } | { kind: 'closed' | 'not-taken' | 'other-copy' }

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

  /**
   * Begins a conversation about a task of Teil 3, unless one about it goes on: then that one is the learner's. Refused
   * once `perDay` were begun since the start of this day (UTC, as the AI's days). Begins of one learner wait for each
   * other, so that several at once can't each find room for one more (fix 1).
   */
  async begin(task: number, perDay: number): Promise<'begun' | 'per-day'> {
    return this.transaction(async (run) => {
      await run(sql`SELECT pg_advisory_xact_lock(hashtext('exam-conversation-begin'), ${this.learnerId}::int)`)
      const [goesOn] = await run(sql`
        SELECT 1 FROM "exam_speaking_answers" WHERE "learner_id" = ${this.learnerId} AND "task_id" = ${task} AND "state" IN ('draft', 'waiting', 'running')
      `)
      if (goesOn) return 'begun'
      const [today] = await run(sql`
        SELECT COUNT(*)::int AS "count" FROM "exam_speaking_answers" JOIN "exam_tasks" ON "exam_tasks"."id" = "exam_speaking_answers"."task_id"
        WHERE "exam_speaking_answers"."learner_id" = ${this.learnerId} AND "exam_tasks"."part" = 'sprechen-3'
          AND "exam_speaking_answers"."created_at" >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
      `)
      if (Number(today.count) >= perDay) return 'per-day'
      await run(sql`
        INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "round", "state", "updated_at", "created_at")
        SELECT ${this.learnerId}::int, ${task}::int, COALESCE(MAX("round"), 0) + 1, 'draft', now(), now()
        FROM "exam_speaking_answers" WHERE "learner_id" = ${this.learnerId} AND "task_id" = ${task}
        ON CONFLICT ("learner_id", "task_id", "round") DO NOTHING
      `)
      return 'begun'
    })
  }

  private async transaction<T>(work: (run: Run) => Promise<T>): Promise<T> {
    const payload = await this.payload()
    return inTransaction(payload, async (req) => {
      const database = (await transactionOf(payload, req))!
      return work(async (query) => (await database.execute(query)).rows as Record<string, unknown>[])
    })
  }

  /** Works on a conversation of the learner's with it locked; `conversation` is undefined when there is none such. */
  private locked<T>(answer: number, work: (run: Run, conversation: Locked | undefined) => Promise<T>): Promise<T> {
    return this.transaction(async (run) => {
      const [conversation] = await run(sql`
        SELECT "exam_speaking_answers"."state", "exam_speaking_answers"."ended_at" FROM "exam_speaking_answers"
        JOIN "exam_tasks" ON "exam_tasks"."id" = "exam_speaking_answers"."task_id" AND "exam_tasks"."part" = 'sprechen-3'
        WHERE "exam_speaking_answers"."learner_id" = ${this.learnerId} AND "exam_speaking_answers"."id" = ${answer}
        FOR UPDATE OF "exam_speaking_answers"
      `)
      return work(run, conversation)
    })
  }

  /**
   * The sound of the learner's turns said and not sent, of one turn or all: nobody will send it any more. Its transcript is
   * not waited for either. Answers the files to remove.
   */
  private async dropUnsentSound(run: Run, answer: number, index?: number): Promise<string[]> {
    const rows = await run(sql`
      UPDATE "exam_recordings" SET "file" = NULL, "audio_gone_at" = COALESCE("audio_gone_at", now()), "updated_at" = now(),
        "failure" = CASE WHEN "transcription" = 'waiting' THEN 'gone' ELSE "failure" END,
        "transcription" = CASE WHEN "transcription" = 'waiting' THEN 'failed' ELSE "transcription" END::enum_exam_recordings_transcription
      FROM (
        SELECT "id", "file" FROM "exam_recordings" WHERE "learner_id" = ${this.learnerId} AND "answer_id" = ${answer} AND "kind" = 'turn'
          AND "confirmed_at" IS NULL AND "file" IS NOT NULL ${index === undefined ? sql`` : sql`AND "index" = ${index}`} FOR UPDATE
      ) AS "before"
      WHERE "exam_recordings"."id" = "before"."id" RETURNING "before"."file"
    `)
    return rows.map(({ file }) => String(file))
  }

  /** Ends a locked conversation that goes on: a partner's turn that waits or failed goes with it, and unsent sound. */
  private async close(run: Run, answer: number, ending: ConversationEnding): Promise<string[]> {
    await run(sql`UPDATE "exam_speaking_answers" SET "ended_at" = now(), "ending" = ${ending}, "updated_at" = now() WHERE "id" = ${answer}`)
    // One that waits would be paid for and never read, one that failed has nothing in it.
    await run(sql`DELETE FROM "exam_conversation_turns" WHERE "answer_id" = ${answer} AND "speaker" = 'partner' AND "state" IN ('waiting', 'failed')`)
    return this.dropUnsentSound(run, answer)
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
    return this.locked<Kept>(answer, async (run, conversation) => {
      if (!conversation) return { kind: 'closed' }
      const turns = (await run(sql`SELECT ${turnColumns} FROM "exam_conversation_turns" WHERE "answer_id" = ${answer} ORDER BY "index"`)).map(toTurn)
      const there = turns.find(({ index }) => index === turn.index)
      if (there) return there.speaker === 'learner' && there.take === turn.take ? { files: [], kind: 'sent', partner: false } : { kind: 'other-copy' }
      if (conversation.state !== 'draft' || conversation.ended_at) return { kind: 'closed' }
      const last = turns.at(-1)
      if (turn.index !== turns.length || (last && (last.speaker !== 'partner' || last.state !== 'done'))) return { kind: 'other-copy' }

      const files: string[] = []
      if (turn.recording !== null) {
        // The transcript the learner confirmed by sending it: the sound goes.
        const [said] = await run(sql`
          UPDATE "exam_recordings" SET "text" = ${turn.text}, "confirmed_at" = now(), "file" = NULL, "audio_gone_at" = COALESCE("audio_gone_at", now()), "updated_at" = now()
          FROM (SELECT "id", "file" FROM "exam_recordings" WHERE "id" = ${turn.recording} AND "learner_id" = ${this.learnerId} AND "answer_id" = ${answer}
            AND "kind" = 'turn' AND "index" = ${turn.index} AND "transcription" = 'done' AND "confirmed_at" IS NULL FOR UPDATE) AS "before"
          WHERE "exam_recordings"."id" = "before"."id" RETURNING "before"."file"
        `)
        if (!said) return { kind: 'not-taken' }
        if (said.file) files.push(String(said.file))
      } else {
        // Said, then typed after all: the sound is not the turn's.
        files.push(...(await this.dropUnsentSound(run, answer, turn.index)))
      }
      await run(sql`
        INSERT INTO "exam_conversation_turns" ("learner_id", "answer_id", "index", "speaker", "state", "text", "spoken", "take", "updated_at", "created_at")
        VALUES (${this.learnerId}, ${answer}, ${turn.index}, 'learner', 'done', ${turn.text}, ${turn.recording !== null}, ${turn.take}, now(), now())
      `)

      const [clock] = await run(sql`SELECT ${overdue(sql`${answer}::int`, rules.seconds)} AS "over"`)
      const ending: ConversationEnding | null = partnerRequestsOf(turns) >= rules.maxPartnerTurns ? 'turns' : clock.over === true ? 'time' : null
      if (ending) {
        files.push(...(await this.close(run, answer, ending)))
      } else {
        await run(sql`
          INSERT INTO "exam_conversation_turns" ("learner_id", "answer_id", "index", "speaker", "state", "spoken", "updated_at", "created_at")
          VALUES (${this.learnerId}, ${answer}, ${turn.index + 1}, 'partner', 'waiting', false, now(), now())
        `)
      }
      return { files, kind: 'sent', partner: ending === null }
    })
  }

  /**
   * Asks for the partner's last turn again, once it failed for a reason that may pass: at most `maxAsksAgain` times, and
   * each time counts against its turns. A conversation past its time ends instead (fix 1). `files`: sound to remove.
   */
  async askAgain(answer: number, index: number, rules: TurnRules): Promise<{ asked: boolean; files: string[] }> {
    return this.locked(answer, async (run, conversation) => {
      if (!conversation || conversation.state !== 'draft' || conversation.ended_at) return { asked: false, files: [] }
      const [clock] = await run(sql`SELECT ${overdue(sql`${answer}::int`, rules.seconds)} AS "over"`)
      if (clock.over === true) return { asked: false, files: await this.close(run, answer, 'time') }
      const turns = (await run(sql`SELECT ${turnColumns} FROM "exam_conversation_turns" WHERE "answer_id" = ${answer} ORDER BY "index"`)).map(toTurn)
      if (partnerRequestsOf(turns) >= rules.maxPartnerTurns) return { asked: false, files: [] }
      const rows = await run(sql`
        UPDATE "exam_conversation_turns" SET "state" = 'waiting', "failure" = NULL, "lease" = NULL, "asked_again" = COALESCE("asked_again", 0) + 1, "updated_at" = now()
        WHERE "answer_id" = ${answer} AND "index" = ${index} AND "speaker" = 'partner' AND "state" = 'failed'
          AND COALESCE("asked_again", 0) < ${rules.maxAsksAgain} AND NOT COALESCE("failure", '') = ANY(${sql.param(lastingPartnerFailures)}::text[])
        RETURNING "id"
      `)
      return { asked: rows.length > 0, files: [] }
    })
  }

  /** Ends the conversation, if it goes on (fix 1: with it locked, so that a turn being sent can't slip past). */
  async finish(answer: number, ending: ConversationEnding): Promise<string[]> {
    return this.locked(answer, async (run, conversation) =>
      conversation && conversation.state === 'draft' && !conversation.ended_at ? this.close(run, answer, ending) : [],
    )
  }

  /** Ends the conversation as `time`, if it goes on past `seconds`. Answers the files to remove. */
  async endIfOverdue(answer: number, seconds: number): Promise<string[]> {
    return this.locked(answer, async (run, conversation) => {
      if (!conversation || conversation.state !== 'draft' || conversation.ended_at) return []
      const [clock] = await run(sql`SELECT ${overdue(sql`${answer}::int`, seconds)} AS "over"`)
      return clock.over === true ? this.close(run, answer, 'time') : []
    })
  }
}
