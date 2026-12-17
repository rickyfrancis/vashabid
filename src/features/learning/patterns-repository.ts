import { sql } from '@payloadcms/db-postgres/drizzle'

import { grammaticalCases, grammaticalNumbers } from '@/features/words/forms'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { adjectivesForMostNouns, type PatternAdjective, type PatternAdjectivesPort } from './adjective-patterns'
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

type AdjectiveRow = { forms: Record<string, string>; lemma: string; noun_ids: null | number[]; word_id: number }

/**
 * The adjectives pattern cards about endings (#95) ask with, in one query:
 * those with a strong (not weak) collocation with a noun, listed with either
 * word, both among the words asked for, published and active; and those that
 * suit most nouns. Each with its whole declension, so one without is left out.
 */
export class PayloadPatternAdjectives implements PatternAdjectivesPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findAdjectives(wordIds: readonly WordId[]): Promise<PatternAdjective[]> {
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const ids = JSON.stringify(wordIds.map(Number))

    const result = await db.execute(sql`
      WITH asked AS MATERIALIZED (
        SELECT w."id", w."import_key", w."word_type"::text AS "word_type"
        FROM "words" w
        WHERE w."id" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)::integer)
          AND w."_status" = 'published' AND w."lifecycle_status" = 'active' AND w."word_type" IN ('noun', 'adjective')
      ), pairs AS (
        SELECT DISTINCT
          CASE WHEN word."word_type" = 'adjective' THEN word."id" ELSE partner."id" END AS "adjective_id",
          CASE WHEN word."word_type" = 'adjective' THEN partner."id" ELSE word."id" END AS "noun_id"
        FROM asked word
        JOIN "words_collocations" c ON c."_parent_id" = word."id" AND c."weak" IS NOT TRUE
        JOIN asked partner ON partner."import_key" = c."partner_word" AND partner."word_type" <> word."word_type"
      ), chosen AS (
        SELECT "adjective_id" AS "id", jsonb_agg("noun_id") AS "noun_ids" FROM pairs GROUP BY "adjective_id"
        UNION ALL
        SELECT w."id", NULL FROM "words" w
        WHERE w."lemma" IN (${sql.join(adjectivesForMostNouns.map((lemma) => sql`${lemma}`), sql`, `)})
          AND w."word_type" = 'adjective' AND w."_status" = 'published' AND w."lifecycle_status" = 'active'
          AND w."id" NOT IN (SELECT "adjective_id" FROM pairs)
      )
      SELECT chosen."id" AS "word_id", w."lemma", chosen."noun_ids",
        (SELECT jsonb_object_agg(d."declension" || ' ' || d."grammatical_case" || ' ' || d."gender", d."form")
          FROM "words_adjective_declension" d WHERE d."_parent_id" = chosen."id") AS "forms"
      FROM chosen
      JOIN "words" w ON w."id" = chosen."id"
      WHERE EXISTS (SELECT 1 FROM "words_adjective_declension" d WHERE d."_parent_id" = chosen."id")
    `)

    return ((result.rows ?? []) as AdjectiveRow[]).map((row) => ({
      forms: row.forms,
      lemma: row.lemma,
      nounIds: row.noun_ids ?? [],
      wordId: Number(row.word_id),
    }))
  }
}
