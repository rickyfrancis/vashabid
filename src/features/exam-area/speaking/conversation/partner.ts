import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { hasFeature, hasExam } from '@/features/account-features/features'
import { ExamService } from '@/features/exam/service'
import type { ExamTaskWithAnswers } from '@/features/exam/types'
import { ai as sharedAi, type AiFailure, type AiResult, type AiService, type ConversationTurn } from '@/lib/ai'
import { databaseOf } from '@/lib/ai/spending'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { oncePerProcess } from '@/lib/rate-limit'
import { storable } from '../../writing/letter'
import { partnerInstructions, SETTLED_MARK } from './instructions'
import { overdue, toTurn, turnColumns } from './repository'
import { CONVERSATION_SECONDS, HISTORY_TURNS, MAX_PARTNER_TEXT } from './rules'

/** How long a partner's turn stays with a server that says nothing. It says something three times as often. */
const LEASE_MS = 2 * 60_000
/** How far the clock of a server may go back between taking a turn and asking the AI layer, which uses the same clock. */
const CLOCK_SLACK_MS = 10_000

/** The leases of the turns that this server is asking for, whichever copy of this module does. */
const atWork = oncePerProcess('partner-turns-being-asked', () => new Set<string>())

interface Claimed {
  answer: number
  id: number
  index: number
  learner: number
  lease: string
}

/** The task of a conversation, as the partner gets it: never its model conversation. */
export interface PartnerTask {
  examiner: string[]
  points: string[]
  situation: null | string
  title: string
}

/** A task of Teil 3 as the partner and the grading get it. */
export const partnerTaskOf = (found: ExamTaskWithAnswers): PartnerTask => ({
  examiner: found.script.filter(({ role }) => role === 'examiner').map(({ text }) => text),
  points: found.task.points,
  situation: found.task.situation,
  title: found.title,
})

/** What the partner is asked for its next turn, without the account. The learner's turns are data, never instructions. */
export function partnerRequest(task: PartnerTask, turns: ConversationTurn[]) {
  return {
    data: [
      { name: 'task', text: task.title },
      { name: 'situation', text: task.situation ?? '' },
      { name: 'points', text: task.points.join('\n') },
      { name: 'examiner', text: task.examiner.join('\n') },
    ].filter(({ text }) => text.trim() !== ''),
    instructions: partnerInstructions,
    purpose: 'conversation' as const,
    turns,
  }
}

/** The mark, however it is written: the learner can't write it, and the partner's counts only at the end (fix 1). */
const ANY_MARK = /\[\s*fertig\s*\]/gi

/** A learner's turn as the partner gets it: a mark in it is plain text, so that it can't be handed back to end the conversation. */
export const withoutMark = (text: string) => text.replace(ANY_MARK, '(FERTIG)')

/** Cut after the last sentence that fits, or else after the last word, so that a turn the learner was talked into is short. */
function shortened(text: string): string {
  if (text.length <= MAX_PARTNER_TEXT) return text
  const room = text.slice(0, MAX_PARTNER_TEXT)
  const sentence = Math.max(...['. ', '! ', '? '].map((end) => room.lastIndexOf(end)))
  if (sentence > 0) return room.slice(0, sentence + 1)
  // Before the word that goes over the limit, or at the limit when it is all one word (fix 2, N2).
  const space = room.lastIndexOf(' ')
  return `${room.slice(0, space > 0 ? space : MAX_PARTNER_TEXT - 1).trimEnd()}…`
}

/**
 * The partner's turn as the learner sees it, and whether it says that every point is agreed: only a mark at its very end
 * does. Null: nothing to show.
 */
export function readPartnerTurn(answer: string): null | { settled: boolean; text: string } {
  const settled = answer.trimEnd().endsWith(SETTLED_MARK)
  const text = shortened(storable(answer.replace(ANY_MARK, '').replace(/\s+/g, ' ').trim()))
  return text === '' ? null : { settled, text }
}

/**
 * Asks the AI for the partner's turns that wait (#155), outside of the page's request, which only stores the learner's
 * turn: the page asks now and then until the partner has spoken.
 *
 * A turn is taken with a lease, renewed while it is on its way, so that no two servers ask for the same one. A lease that
 * has run out means that the server stopped: if nothing was paid for the turn yet, it waits again; otherwise it failed,
 * and only the learner asks again. A turn that failed is never asked for again by itself.
 */
export class PartnerRunner {
  private readonly ai: AiService
  private readonly leaseMs: number
  private readonly payload: () => Promise<Payload>

  constructor({ ai, leaseMs = LEASE_MS, payload = getPayloadClient }: { ai: AiService; leaseMs?: number; payload?: () => Promise<Payload> }) {
    this.ai = ai
    this.leaseMs = leaseMs
    this.payload = payload
  }

  /** Asks until no turn waits. Never throws; what is left over is found by the next run. */
  async work(): Promise<void> {
    try {
      await this.takeBack()
      await this.endOverdue()
      for (let claimed = await this.claim(); claimed; claimed = await this.claim()) await this.answer(claimed)
    } catch (error) {
      console.error(`The AI partner could not answer (${kindOf(error)}).`)
    }
  }

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get leaseEnd(): SQL {
    return sql`now() + ${this.leaseMs / 1_000} * interval '1 second'`
  }

  private async takeBack(): Promise<void> {
    const mayBePaid = sql`EXISTS (
      SELECT 1 FROM "ai_usage" WHERE "ai_usage"."learner_id" = "exam_conversation_turns"."learner_id" AND "purpose" = 'conversation'
        AND "ai_usage"."work" = 'exam_conversation_turns:' || "exam_conversation_turns"."id"
        AND "ai_usage"."created_at" >= "claimed_at" - ${CLOCK_SLACK_MS / 1_000} * interval '1 second'
    )`
    const stopped = sql`"state" = 'running' AND "lease_until" < now() AND NOT "lease" = ANY(${sql.param([...atWork])}::text[])`
    const ended = sql`EXISTS (
      SELECT 1 FROM "exam_speaking_answers" WHERE "id" = "exam_conversation_turns"."answer_id" AND ("state" <> 'draft' OR "ended_at" IS NOT NULL)
    )`
    // Of a conversation that ended meanwhile, one that nothing was paid for goes: nobody waits for it (fix 1, 3).
    await this.run(sql`DELETE FROM "exam_conversation_turns" WHERE ${stopped} AND ${ended} AND NOT ${mayBePaid}`)
    // One that may be paid for keeps its lease: the server that paid, if it still runs, stores what it got (fix 1, 4).
    await this.run(sql`
      UPDATE "exam_conversation_turns" SET "updated_at" = now(), "lease" = CASE WHEN ${mayBePaid} THEN "lease" END,
        "state" = CASE WHEN ${mayBePaid} THEN 'failed' ELSE 'waiting' END::enum_exam_conversation_turns_state,
        "failure" = CASE WHEN ${mayBePaid} THEN 'interrupted' END
      WHERE ${stopped}
    `)
  }

  /**
   * Ends, as `time`, a conversation whose partner's turn waits past its about 6 minutes: that turn goes unasked and unpaid
   * (fix 1, 5). The learner's unsent sound goes with the next look at the page, or the hourly clean-up.
   */
  private async endOverdue(): Promise<void> {
    await this.run(sql`
      WITH "over" AS (
        UPDATE "exam_speaking_answers" SET "ended_at" = now(), "ending" = 'time', "updated_at" = now()
        WHERE "state" = 'draft' AND "ended_at" IS NULL AND ${overdue(sql`"exam_speaking_answers"."id"`, CONVERSATION_SECONDS)}
          AND EXISTS (SELECT 1 FROM "exam_conversation_turns" WHERE "answer_id" = "exam_speaking_answers"."id" AND "state" = 'waiting')
        RETURNING "id"
      )
      DELETE FROM "exam_conversation_turns" WHERE "answer_id" IN (SELECT "id" FROM "over") AND "speaker" = 'partner' AND "state" IN ('waiting', 'failed')
    `)
  }

  private async claim(): Promise<Claimed | null> {
    const lease = crypto.randomUUID()
    // By the clock of this server, as the AI layer's books are, which it is compared with.
    const claimedAt = new Date().toISOString()
    const [row] = await this.run(sql`
      UPDATE "exam_conversation_turns" SET "state" = 'running', "lease" = ${lease}, "claimed_at" = ${claimedAt}, "lease_until" = ${this.leaseEnd}, "updated_at" = now()
      WHERE "id" = (
        SELECT "exam_conversation_turns"."id" FROM "exam_conversation_turns"
        JOIN "exam_speaking_answers" ON "exam_speaking_answers"."id" = "exam_conversation_turns"."answer_id"
          AND "exam_speaking_answers"."state" = 'draft' AND "exam_speaking_answers"."ended_at" IS NULL
          AND NOT ${overdue(sql`"exam_speaking_answers"."id"`, CONVERSATION_SECONDS)}
        WHERE "exam_conversation_turns"."state" = 'waiting'
        ORDER BY "exam_conversation_turns"."updated_at", "exam_conversation_turns"."id" LIMIT 1 FOR UPDATE OF "exam_conversation_turns" SKIP LOCKED
      )
      RETURNING "id", "answer_id", "learner_id", "index"
    `)
    return row ? { answer: Number(row.answer_id), id: Number(row.id), index: Number(row.index), learner: Number(row.learner_id), lease } : null
  }

  private async answer(claimed: Claimed): Promise<void> {
    atWork.add(claimed.lease)
    // One that fails is made up for by the next.
    const renewal = setInterval(() => void this.renew(claimed).catch(() => {}), this.leaseMs / 3)
    try {
      await this.keep(claimed, await this.ask(claimed))
    } finally {
      clearInterval(renewal)
      atWork.delete(claimed.lease)
    }
  }

  private async ask(claimed: Claimed): Promise<AiResult<string>> {
    const [answer] = await this.run(sql`SELECT "task_id" FROM "exam_speaking_answers" WHERE "id" = ${claimed.answer}`)
    const found = answer && (await new ExamService(this.payload).getTaskWithAnswers(Number(answer.task_id), { retired: true }))
    if (!found) return { kind: 'failed' }
    // The latest turns only, so that a request stays small however long the turns were (fix 1, L3).
    const before = (
      await this.run(sql`
        SELECT * FROM (SELECT ${turnColumns} FROM "exam_conversation_turns" WHERE "answer_id" = ${claimed.answer} AND "index" < ${claimed.index}
          ORDER BY "index" DESC LIMIT ${HISTORY_TURNS}) AS "latest" ORDER BY "index"
      `)
    ).map(toTurn)
    const task = partnerTaskOf(found)
    const turns: ConversationTurn[] = before.map(({ speaker, text }) =>
      speaker === 'partner' ? { from: 'ai', text: text ?? '' } : { from: 'learner', text: withoutMark(text ?? '') },
    )
    return this.ai.converse({
      account: { id: claimed.learner },
      objection: () => this.objection(claimed),
      ...partnerRequest(task, turns),
      work: `exam_conversation_turns:${claimed.id}`,
    })
  }

  /** False when the turn is another server's, or nobody's, by now. */
  private async renew({ lease }: Claimed): Promise<boolean> {
    const rows = await this.run(sql`UPDATE "exam_conversation_turns" SET "lease_until" = ${this.leaseEnd} WHERE "lease" = ${lease} AND "state" = 'running' RETURNING "id"`)
    return rows.length > 0
  }

  /** Why the turn should not be asked for after all, right before it is paid for. The AI layer asks for the agreement itself. */
  private async objection(claimed: Claimed): Promise<AiFailure | null> {
    if (!(await this.renew(claimed))) return 'failed'
    const user = await (await this.payload()).findByID({
      collection: 'users',
      depth: 0,
      disableErrors: true,
      id: claimed.learner,
      overrideAccess: true,
      select: { accountStatus: true, exams: true, features: true },
    })
    return hasExam(user, 'dtz-b1') && hasFeature(user, 'ai') ? null : 'not-allowed'
  }

  /** Stores what came of it, if the turn is still this lease's. A turn that says every point is agreed ends the conversation. */
  private async keep({ answer, id, lease }: Claimed, result: AiResult<string>): Promise<void> {
    const turn = result.kind === 'answered' ? readPartnerTurn(result.value) : null
    const outcome = turn
      ? sql`"state" = 'done', "failure" = NULL, "text" = ${turn.text}`
      : sql`"state" = 'failed', "failure" = ${result.kind === 'answered' ? 'invalid-answer' : result.kind}`
    const settle = turn?.settled
      ? sql`, "settled" AS (UPDATE "exam_speaking_answers" SET "ended_at" = now(), "ending" = 'settled', "updated_at" = now()
          WHERE "id" = ${answer} AND "state" = 'draft' AND "ended_at" IS NULL AND EXISTS (SELECT 1 FROM "kept"))`
      : sql``
    const store = () =>
      this.run(sql`
        WITH "kept" AS (UPDATE "exam_conversation_turns" SET ${outcome}, "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease} RETURNING "id")${settle}
        SELECT "id" FROM "kept"
      `)
    await store().catch(store)
  }
}

/** The partner of this installation. */
export const partnerRunner = () => new PartnerRunner({ ai: sharedAi() })
