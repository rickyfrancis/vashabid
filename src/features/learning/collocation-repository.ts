import { sql } from '@payloadcms/db-postgres/drizzle'

import type { GrammaticalCase } from '@/features/words/forms'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { CollocationPair, CollocationPairsPort } from './collocation-cards'
import type { WordId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

type PairRow = {
  count: null | number | string
  example_english: null | string
  example_german: null | string
  example_words: unknown
  grammatical_case: GrammaticalCase | null
  kind: CollocationPair['kind']
  partner_id: number
  partner_word_type: string
  pattern: null | string
  phrase: null | string
  score: null | number | string
  word_id: number
  word_type: string
}

const numberOrNull = (value: null | number | string) => (value === null ? null : Number(value))

/** An example's list words (import keys), as the import linked them. */
const importKeys = (words: unknown): string[] =>
  Array.isArray(words) ? words.filter((key): key is string => typeof key === 'string') : []

/**
 * #25's word pairs for collocation cards (#88), in one query: a word's strong
 * (not weak) collocations whose partner is a list word (by its import key),
 * and its fixed prepositions with the preposition's list word (by lemma),
 * both words published and active and among the words asked for. The
 * relation rows are found through their parent index, so the query reads
 * only the asked words' rows.
 */
export class PayloadCollocationPairs implements CollocationPairsPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findPairs(wordIds: readonly WordId[]): Promise<CollocationPair[]> {
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // One JSON parameter: drizzle would expand a JS array into one parameter per element.
    const ids = JSON.stringify(wordIds.map(Number))

    const result = await db.execute(sql`
      WITH asked AS (
        SELECT w."id", w."word_type", w."lemma", w."import_key"
        FROM "words" w
        WHERE w."id" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)::integer)
          AND w."_status" = 'published' AND w."lifecycle_status" = 'active'
      )
      SELECT 'collocation' AS "kind", word."id" AS "word_id", word."word_type"::text AS "word_type",
        partner."id" AS "partner_id", partner."word_type"::text AS "partner_word_type",
        c."pattern"::text AS "pattern", COALESCE(c."grammatical_case"::text, c."fixed_case"::text) AS "grammatical_case", c."phrase",
        c."example_german_sentence" AS "example_german", c."example_english_translation" AS "example_english",
        c."example_words",
        c."measures_count" AS "count", c."measures_score" AS "score"
      FROM asked word
      JOIN "words_collocations" c ON c."_parent_id" = word."id"
      JOIN asked partner ON partner."import_key" = c."partner_word"
      WHERE c."weak" IS NOT TRUE
      UNION ALL
      SELECT 'fixed-preposition', word."id", word."word_type"::text,
        partner."id", partner."word_type"::text,
        NULL, f."grammatical_case"::text, f."display",
        f."example_german_sentence", f."example_english_translation", f."example_words",
        f."measures_count", NULL
      FROM asked word
      JOIN "words_fixed_prepositions" f ON f."_parent_id" = word."id"
      JOIN asked partner ON partner."lemma" = f."preposition" AND partner."word_type" = 'preposition'
    `)

    return ((result.rows ?? []) as PairRow[]).map((row) => ({
      count: numberOrNull(row.count),
      example: row.example_german
        ? { english: row.example_english ?? null, german: row.example_german, words: importKeys(row.example_words) }
        : null,
      grammaticalCase: row.grammatical_case ?? null,
      kind: row.kind,
      partnerId: Number(row.partner_id),
      partnerWordType: row.partner_word_type,
      pattern: row.pattern ?? null,
      phrase: row.phrase && row.phrase.trim() !== '' ? row.phrase : null,
      score: numberOrNull(row.score),
      wordId: Number(row.word_id),
      wordType: row.word_type,
    }))
  }
}
