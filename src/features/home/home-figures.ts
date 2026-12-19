import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ActingLearner } from '@/features/learning/repository'
import type { ReviewCardType } from '@/features/learning/review-types'
import type { ReviewDay } from '@/features/progress/review-days'
import { getPayloadClient } from '@/lib/payload'

type Database = { drizzle: { execute: (query: unknown) => Promise<{ rows?: unknown[] }> } }

/**
 * The figures of the personal Home (#172), each by one small query, for the signed-in learner only: the review page
 * builds its whole session to know them, which is too much for every view of Home.
 */
export class PayloadHomeFigures {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private async database(learnerId: number | string): Promise<Database['drizzle']> {
    if (String(learnerId) !== String(this.user.id)) throw new Error("Refusing to read another learner's figures")
    return ((await this.payload()).db as unknown as Database).drizzle
  }

  /**
   * The cards of these types due by now. A word's card counts while the word is published and active and in the
   * vocabulary, neither known nor retired, as in the review; a collocation card needs its partner there too. The
   * review also drops what Wörter no longer backs and hidden words, so it can show a few less.
   */
  async dueCards(learnerId: number | string, now: Date, cardTypes: readonly ReviewCardType[]): Promise<number> {
    const database = await this.database(learnerId)
    if (cardTypes.length === 0) return 0
    const inVocabulary = (column: unknown) => sql`EXISTS (
      SELECT 1 FROM "vocabulary" v JOIN "words" w ON w."id" = v."word_id"
      WHERE v."learner_id" = c."learner_id" AND v."word_id" = ${column}
        AND v."known" IS NOT TRUE AND v."retired" IS NOT TRUE
        AND w."_status" = 'published' AND w."lifecycle_status" = 'active'
    )`
    const { rows } = await database.execute(sql`
      SELECT count(*) AS "due" FROM "review_cards" c
      WHERE c."learner_id" = ${Number(learnerId)} AND c."due" <= ${now.toISOString()}
        AND c."card_type"::text IN (${sql.join(cardTypes.map((type) => sql`${type}`), sql`, `)})
        AND (c."word_id" IS NULL OR ${inVocabulary(sql`c."word_id"`)})
        AND (c."partner_id" IS NULL OR ${inVocabulary(sql`c."partner_id"`)})
    `)
    return Number((rows?.[0] as { due: number | string } | undefined)?.due ?? 0)
  }

  /** Reviews per UTC day from `since` on. */
  async reviewDays(learnerId: number | string, since: Date): Promise<ReviewDay[]> {
    const database = await this.database(learnerId)
    const { rows } = await database.execute(sql`
      SELECT to_char("reviewed_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "day", count(*) AS "reviews"
      FROM "review_logs"
      WHERE "learner_id" = ${Number(learnerId)} AND "reviewed_at" >= ${since.toISOString()}
      GROUP BY 1
      ORDER BY 1
    `)
    return ((rows ?? []) as { day: string; reviews: number | string }[]).map((row) => ({ day: row.day, reviews: Number(row.reviews) }))
  }
}
