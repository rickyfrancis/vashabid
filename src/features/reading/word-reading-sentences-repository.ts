import { sql } from '@payloadcms/db-postgres/drizzle'

import { SENTENCE_SPACE, sentenceIdentity } from '@/features/learning/shared-sentences'
import { getPayloadClient } from '@/lib/payload/getPayload'

/** The most reading sentences one word page shows. */
export const WORD_PAGE_READING_SENTENCE_LIMIT = 3

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

export class PayloadWordReadingSentences {
  constructor(private readonly payload = getPayloadClient) {}

  async findContaining(slug: string, shownSentences: readonly string[]): Promise<{ germanSentence: string }[]> {
    // JSON, as drizzle would expand a JS array into one parameter per element.
    const shown = JSON.stringify(shownSentences.map(sentenceIdentity))
    const edges = `^${SENTENCE_SPACE}+|${SENTENCE_SPACE}+$`
    const spaces = `${SENTENCE_SPACE}+`
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const { rows } = await db.execute(sql`
      SELECT r."german_sentence" AS "germanSentence"
      FROM "reading_pool" r
      WHERE r."token_links" @> (
          SELECT jsonb_build_array(jsonb_build_object('word', w."id")) FROM "words" w WHERE w."slug" = ${slug}
        )
        AND r."_status" = 'published' AND r."lifecycle_status" = 'active'
        -- The same sentence as sentenceIdentity compares it.
        AND regexp_replace(regexp_replace(normalize(r."german_sentence", NFC), ${edges}, '', 'g'), ${spaces}, ' ', 'g')
          NOT IN (SELECT value FROM jsonb_array_elements_text(${shown}::jsonb))
      ORDER BY r."batch", r."order", r."id"
      LIMIT ${WORD_PAGE_READING_SENTENCE_LIMIT}
    `)
    return (rows ?? []) as { germanSentence: string }[]
  }
}
