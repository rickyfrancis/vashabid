import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'

/** An exam phrase of the learner's phrase cards (#147), as the exam day page shows it. */
export interface DayPhrase {
  english: string
  german: string
  id: number
}

/** Before the learner chooses, the first phrase cards they got; and the most they may choose. */
export const FIRST_PHRASES = 6
export const MOST_PHRASES = 10

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/** The phrases to read before the exam (#161), from one signed-in learner's phrase cards of active phrases. */
export class PayloadDayPhrases {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload> = getPayloadClient,
  ) {}

  private async rows(query: unknown): Promise<Record<string, unknown>[]> {
    return (await ((await this.payload()).db as unknown as { drizzle: Executor }).drizzle.execute(query)).rows
  }

  /** All phrases of the learner's phrase cards, the oldest card first, and those chosen, in their order. */
  async list(): Promise<{ all: DayPhrase[]; chosen: DayPhrase[] }> {
    const learner = Number(this.learner.id)
    const [rows, profile] = await Promise.all([
      this.rows(sql`SELECT p."id", p."german", p."english" FROM "review_cards" c JOIN "exam_phrases" p ON p."id" = c."phrase_id"
        WHERE c."learner_id" = ${learner} AND c."card_type" = 'phrase' AND p."_status" = 'published' AND p."lifecycle_status" = 'active'
        ORDER BY c."created_at", c."id"`),
      this.rows(sql`SELECT "day_phrases" FROM "exam_profiles" WHERE "learner_id" = ${learner}`),
    ])
    const all = rows.map((row) => ({ english: String(row.english), german: String(row.german), id: Number(row.id) }))
    const ids = profile[0]?.day_phrases
    if (!Array.isArray(ids)) return { all, chosen: all.slice(0, FIRST_PHRASES) }
    return { all, chosen: ids.flatMap((id) => all.find((phrase) => phrase.id === id) ?? []) }
  }

  /** Keeps a choice: at most ten of the learner's own phrase cards; what is not one of them is left out. */
  async choose(ids: unknown): Promise<boolean> {
    if (!Array.isArray(ids) || ids.length > MOST_PHRASES || !ids.every((id) => Number.isSafeInteger(id) && id > 0)) return false
    const own = new Set((await this.list()).all.map(({ id }) => id))
    const chosen = [...new Set(ids as number[])].filter((id) => own.has(id))
    await this.rows(sql`
      INSERT INTO "exam_profiles" ("learner_id", "focus", "day_phrases", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, true, ${JSON.stringify(chosen)}::jsonb, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "day_phrases" = EXCLUDED."day_phrases", "updated_at" = now()
    `)
    return true
  }
}
