import { sql } from '@payloadcms/db-postgres/drizzle'

import { SENTENCE_SPACE, sentenceIdentity } from '@/features/learning/shared-sentences'
import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import type { StoredSentenceWord } from '@/features/words/sentence-word-repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ShownReadingSentence } from './view-model'

/** The most reading sentences one word page shows. */
export const WORD_PAGE_READING_SENTENCE_LIMIT = 3

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/** Which reading sentences a word page asks for. */
export interface WordReadingSentencesQuery {
  /** The reader wants Bangla: without it none is read (#43). */
  bangla?: boolean
  hideVulgarAndOffensiveWords: boolean
  /** The German texts of the examples the page shows: not repeated. */
  shownSentences: readonly string[]
  slug: string
}

/** A word's reading sentences, with every word their token links name. */
export interface FoundReadingSentences {
  sentences: (ShownReadingSentence & { batch: number })[]
  /** The word's id; null when there is no sentence. */
  wordId: null | number
  words: StoredSentenceWord[]
}

export interface WordReadingSentencesPort {
  /** The first published, active reading sentences that contain the word: earliest batch first, then their order. */
  findContaining(query: WordReadingSentencesQuery): Promise<FoundReadingSentences>
}

type SentenceRow = {
  bangla_translation: null | string
  batch: number | string
  english_translation: null | string
  german_sentence: string
  id: number
  kind: ShownReadingSentence['kind']
  recording_attribution_url: null | string
  recording_license: null | string
  recording_speaker: null | string
  recording_url: null | string
  token_links: ShownReadingSentence['tokenLinks']
  word_id: number
  words: null | StoredSentenceWord[]
}

export class PayloadWordReadingSentences implements WordReadingSentencesPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findContaining({ bangla = false, hideVulgarAndOffensiveWords, shownSentences, slug }: WordReadingSentencesQuery) {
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
      , found AS (
        -- The word's sentences are found through the GIN index on the token links and put in order first
        -- (OFFSET 0 keeps the filters below out of this subquery), so the costly filters run only until
        -- three have passed: a frequent word is in thousands. "batch" + 0 keeps the planner from walking the
        -- batch index instead, which reads every sentence for a word that is in few or none.
        SELECT * FROM (
          SELECT r."id", r."batch", r."order", r."german_sentence", r."english_translation", r."kind", r."token_links",
            r."recording_url", r."recording_speaker", r."recording_license", r."recording_attribution_url", p."id" AS "word_id",
            -- Past Payload's access rules, so the gate is here: reviewed Bangla only (#43).
            CASE WHEN ${bangla}::boolean AND r."review_bangla_reviewed" THEN r."bangla_translation" END AS "bangla_translation"
          FROM (SELECT "id" FROM "words" WHERE "slug" = ${slug}) p
          JOIN "reading_pool" r ON r."token_links" @> jsonb_build_array(jsonb_build_object('word', p."id"))
          WHERE r."_status" = 'published' AND r."lifecycle_status" = 'active'
          ORDER BY r."batch" + 0, r."order", r."id"
          OFFSET 0
        ) c
        WHERE regexp_replace(regexp_replace(normalize(c."german_sentence", NFC), ${edges}, '', 'g'), ${spaces}, ' ', 'g')
            -- The same sentence as sentenceIdentity compares it.
            NOT IN (SELECT value FROM jsonb_array_elements_text(${shown}::jsonb))
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(c."token_links") token
            WHERE token->>'word' IN (SELECT "word_id"::text FROM hidden)
          )
        LIMIT ${WORD_PAGE_READING_SENTENCE_LIMIT}
      )
      SELECT f."id", f."batch", f."german_sentence", f."english_translation", f."bangla_translation", f."kind"::text AS "kind",
        f."token_links",
        f."recording_url", f."recording_speaker", f."recording_license", f."recording_attribution_url", f."word_id",
        (
          SELECT jsonb_agg(jsonb_build_object(
            'id', w."id", 'headword', w."headword", 'slug', w."slug", '_status', w."_status",
            'lifecycleStatus', w."lifecycle_status"
          ))
          FROM "words" w
          WHERE w."id" IN (
            SELECT (token->>'word')::integer FROM jsonb_array_elements(f."token_links") token
          )
        ) AS "words"
      FROM found f
      ORDER BY f."batch", f."order", f."id"
    `)
    const found = (rows ?? []) as SentenceRow[]
    const words = new Map(found.flatMap((row) => row.words ?? []).map((word) => [word.id, word] as const))
    return {
      sentences: found.map((row) => ({
        bangla: { translation: row.bangla_translation },
        batch: Number(row.batch),
        // Only reviewed Bangla is selected.
        review: { banglaReviewed: row.bangla_translation !== null },
        english: { translation: row.english_translation },
        germanSentence: row.german_sentence,
        id: row.id,
        kind: row.kind,
        recordingAttributionUrl: row.recording_attribution_url,
        recordingLicense: row.recording_license,
        recordingSpeaker: row.recording_speaker,
        recordingUrl: row.recording_url,
        tokenLinks: row.token_links,
      })),
      wordId: found[0]?.word_id ?? null,
      words: [...words.values()],
    }
  }
}
