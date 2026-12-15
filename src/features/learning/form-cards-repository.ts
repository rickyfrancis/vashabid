import { sql } from '@payloadcms/db-postgres/drizzle'

import { getPayloadClient } from '@/lib/payload/getPayload'
import { formAlternatives, type PresentForms, type PresentFormsPort } from './form-cards'
import type { WordId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

type VerbRow = { du: null | string; er_sie_es: null | string; word_id: number }

/**
 * The verbs Wörter gives a present change (#93), in one query: published and
 * active, among the words asked for, with the du and the er/sie/es form of
 * their present. The conjugation rows are found through their parent index,
 * so the query reads only the asked words' rows.
 */
export class PayloadPresentForms implements PresentFormsPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findPresentForms(wordIds: readonly WordId[]): Promise<PresentForms[]> {
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // One JSON parameter: drizzle would expand a JS array into one parameter per element.
    const ids = JSON.stringify(wordIds.map(Number))

    const result = await db.execute(sql`
      SELECT w."id" AS "word_id",
        string_agg(c."form", ' / ' ORDER BY c."_order") FILTER (WHERE c."person" = 'second-singular') AS "du",
        string_agg(c."form", ' / ' ORDER BY c."_order") FILTER (WHERE c."person" = 'third-singular') AS "er_sie_es"
      FROM "words" w
      JOIN "words_verb_conjugation" c ON c."_parent_id" = w."id"
      WHERE w."id" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)::integer)
        AND w."_status" = 'published' AND w."lifecycle_status" = 'active'
        AND w."word_type" = 'verb' AND trim(w."verb_present_change") <> ''
        AND c."tense" = 'present' AND c."person" IN ('second-singular', 'third-singular')
      GROUP BY w."id"
    `)

    return ((result.rows ?? []) as VerbRow[]).flatMap((row) => {
      const [du, erSieEs] = [formAlternatives(row.du), formAlternatives(row.er_sie_es)]
      return du.length > 0 && erSieEs.length > 0 ? [{ accepted: [du, erSieEs], wordId: Number(row.word_id) }] : []
    })
  }
}
