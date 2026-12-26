import { sql } from '@payloadcms/db-postgres/drizzle'

import { SENTENCE_SPACE, sentenceIdentity } from '@/features/learning/shared-sentences'
import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import { getPayloadClient } from '@/lib/payload/getPayload'

/** The most reading sentences one word page shows. */
export const WORD_PAGE_READING_SENTENCE_LIMIT = 3

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

export class PayloadWordReadingSentences {
  constructor(private readonly payload = getPayloadClient) {}

  async findContaining({
    hideVulgarAndOffensiveWords,
    shownSentences,
    slug,
  }: {
    hideVulgarAndOffensiveWords: boolean
    shownSentences: readonly string[]
    slug: string
  }): Promise<{ germanSentence: string }[]> {
    const hiddenLabels = JSON.stringify(hideVulgarAndOffensiveWords ? hiddenUsageLabels : [])
    // JSON, as drizzle would expand a JS array into one parameter per element.
    const shown = JSON.stringify(shownSentences.map(sentenceIdentity))
    const edges = `^${SENTENCE_SPACE}+|${SENTENCE_SPACE}+$`
    const spaces = `${SENTENCE_SPACE}+`
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    const { rows } = await db.execute(sql`
      WITH hidden_labels AS (
        SELECT value AS "label" FROM jsonb_array_elements_text(${hiddenLabels}::jsonb)
      ),
      -- isHiddenWord: the word or any of its meanings, archived words too.
      hidden AS (
        SELECT l."parent_id" AS "word_id" FROM "words_usage_labels" l
        WHERE l."value"::text IN (SELECT "label" FROM hidden_labels)
        UNION
        SELECT m."_parent_id" FROM "words_meanings" m
        JOIN "words_meanings_usage_labels" l ON l."parent_id" = m."id"
        WHERE l."value"::text IN (SELECT "label" FROM hidden_labels)
      )
      SELECT r."german_sentence" AS "germanSentence"
      FROM "reading_pool" r
      WHERE r."token_links" @> (
          SELECT jsonb_build_array(jsonb_build_object('word', w."id")) FROM "words" w WHERE w."slug" = ${slug}
        )
        AND r."_status" = 'published' AND r."lifecycle_status" = 'active'
        -- The same sentence as sentenceIdentity compares it.
        AND regexp_replace(regexp_replace(normalize(r."german_sentence", NFC), ${edges}, '', 'g'), ${spaces}, ' ', 'g')
          NOT IN (SELECT value FROM jsonb_array_elements_text(${shown}::jsonb))
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(r."token_links") token
          JOIN hidden h ON h."word_id"::text = token->>'word'
        )
      ORDER BY r."batch", r."order", r."id"
      LIMIT ${WORD_PAGE_READING_SENTENCE_LIMIT}
    `)
    return (rows ?? []) as { germanSentence: string }[]
  }
}
