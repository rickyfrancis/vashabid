import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { databaseOf } from '@/lib/ai/spending'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { fsrs } from './fsrs-scheduler'
import type { ActingLearner } from './repository'
import { PayloadReviewCards } from './review-repository'
import type { MistakeContent } from './review-types'

/** Where a mistake card comes from: a correction of a letter, by its place among the grade's corrections (`gradeOf`). */
export const mistakeSource = (letter: number, correction: number) => `letter:${letter}:${correction}`

interface Executor {
  execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }>
}

/** The database, with transactions. */
const drizzleOf = (payload: Payload) => (payload.db as unknown as { drizzle: Executor & { transaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> } }).drizzle

/** A learner's mistake card, as the page of a letter shows it. */
export interface MistakeCardState {
  source: string
  topic: null | number
}

/**
 * The mistake cards (#147) of one signed-in learner. A card is made only when the learner asks, and taken back with its
 * review log, as both hold what the learner wrote.
 */
export class PayloadMistakeCards {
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

  async find(sources: readonly string[]): Promise<MistakeCardState[]> {
    if (sources.length === 0) return []
    const rows = await this.run(sql`
      SELECT "mistake_source", "mistake_topic_id" FROM "review_cards" WHERE ${this.own} AND "mistake_source" = ANY(${sql.param([...sources])}::text[])
    `)
    return rows.map((row) => ({ source: String(row.mistake_source), topic: row.mistake_topic_id === null ? null : Number(row.mistake_topic_id) }))
  }

  /** Makes the card, once however often the learner taps. `topic: 'keep'` leaves the topic of a card that is there. */
  async make(content: MistakeContent, { now = new Date(), topic }: { now?: Date; topic: 'keep' | 'set' }): Promise<void> {
    const scheduling = (await fsrs()).initialState(now)
    await new PayloadReviewCards(this.learner, this.payload).addMany(this.learner.id, [
      { cardType: 'mistake', createdAt: now, mistake: content, scheduling, wordId: 0 },
    ])
    if (topic === 'set') {
      await this.run(sql`UPDATE "review_cards" SET "mistake_topic_id" = ${content.topic}, "updated_at" = now() WHERE ${this.own} AND "mistake_source" = ${content.source}`)
    }
  }

  /** How many mistake cards of each grammar topic were made since then, by topic id. */
  async countByTopic(since: Date): Promise<Map<number, number>> {
    const rows = await this.run(sql`
      SELECT "mistake_topic_id", count(*)::int AS "cards" FROM "review_cards"
      WHERE ${this.own} AND "card_type" = 'mistake' AND "mistake_topic_id" IS NOT NULL AND "created_at" >= ${since.toISOString()}::timestamptz
      GROUP BY "mistake_topic_id"
    `)
    return new Map(rows.map((row) => [Number(row.mistake_topic_id), Number(row.cards)]))
  }

  /**
   * Takes the card back, with its review log. The card is locked first, so an answer being kept just then is waited for,
   * and its log goes too.
   */
  async takeBack(source: string): Promise<void> {
    await drizzleOf(await this.payload()).transaction(async (tx) => {
      const { rows } = await tx.execute(sql`SELECT "id" FROM "review_cards" WHERE ${this.own} AND "mistake_source" = ${source} FOR UPDATE`)
      const card = rows[0]?.id
      if (card === undefined) return
      await tx.execute(sql`DELETE FROM "review_logs" WHERE ${this.own} AND "card_id" = ${Number(card)}`)
      await tx.execute(sql`DELETE FROM "review_cards" WHERE "id" = ${Number(card)}`)
    })
  }
}

/** Gives the cards of a letter that have no topic yet the topics that the AI named after its grade. */
export async function fillMistakeTopics(payload: Payload, { learner, letter }: { learner: number; letter: number }, topics: readonly (null | number)[]): Promise<void> {
  const named = topics.flatMap((topic, index) => (topic === null ? [] : [{ source: mistakeSource(letter, index), topic }]))
  if (named.length === 0) return
  await databaseOf(payload).execute(sql`
    UPDATE "review_cards" SET "mistake_topic_id" = named.topic, "updated_at" = now()
    FROM jsonb_to_recordset(${JSON.stringify(named)}::jsonb) AS named(source text, topic integer)
    WHERE "learner_id" = ${learner} AND "mistake_source" = named.source AND "mistake_topic_id" IS NULL
  `)
}
