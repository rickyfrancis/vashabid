import { sql } from '@payloadcms/db-postgres/drizzle'

import { grammaticalCases, grammaticalNumbers } from '@/features/words/forms'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { PatternNoun, PatternNounsPort } from './patterns'
import type { WordId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/** A noun's cells by number and case: `singular dative`. */
type NounRow = { forms: Record<string, string>; gender: PatternNoun['gender']; word_id: number }

/**
 * The nouns pattern cards (#94) ask with, in one query: published and active,
 * among the words asked for, with every case form they have. The forms are
 * found through their parent index, so the query reads only the asked words'.
 */
export class PayloadPatternNouns implements PatternNounsPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findNouns(wordIds: readonly WordId[]): Promise<PatternNoun[]> {
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // One JSON parameter: drizzle would expand a JS array into one parameter per element.
    const ids = JSON.stringify(wordIds.map(Number))

    const result = await db.execute(sql`
      SELECT w."id" AS "word_id", w."gender",
        jsonb_object_agg(c."number" || ' ' || c."grammatical_case", c."form") AS "forms"
      FROM "words" w
      JOIN "words_noun_cases" c ON c."_parent_id" = w."id"
      WHERE w."id" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)::integer)
        AND w."_status" = 'published' AND w."lifecycle_status" = 'active' AND w."word_type" = 'noun'
      GROUP BY w."id"
    `)

    return ((result.rows ?? []) as NounRow[]).map((row) => ({
      forms: Object.fromEntries(
        grammaticalNumbers.map((number) => [
          number,
          Object.fromEntries(grammaticalCases.map((grammaticalCase) => [grammaticalCase, row.forms[`${number} ${grammaticalCase}`] ?? null])),
        ]),
      ) as PatternNoun['forms'],
      gender: row.gender ?? null,
      wordId: Number(row.word_id),
    }))
  }
}
