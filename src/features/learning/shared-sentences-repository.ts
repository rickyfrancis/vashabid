import { sql } from '@payloadcms/db-postgres/drizzle'

import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import { findStoredSentenceWords, SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { pairKey } from './collocation-cards'
import type { ExampleId } from './review-types'
import { SENTENCE_SPACE, type SentenceQuery, type SentenceText, type SharedSentence, type SharedSentencesPort } from './shared-sentences'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
  transaction<T>(run: (tx: DrizzleExecutor) => Promise<T>): Promise<T>
}

type SentenceRow = {
  bangla_translation: null | string
  english_translation: null | string
  german_sentence: null | string
  id: number
  kind: string
  meaning_id: null | string
  order: null | number | string
  token_links: SharedSentence['tokenLinks']
  word_id: number
}

/** At most this many sentences per card word: enough to choose from and rotate through. */
export const SENTENCES_PER_CARD_WORD = 24

/**
 * The examples shared-sentence cards (#88) read, in two queries per session:
 * one for the sentences, through the token links' GIN index (`token_links @>
 * [{"word": id}]` per card word), and one for the words they link to. A
 * sentence is read only when every token links to a word of the vocabulary
 * (anything else cannot be comprehensible); per card word its own examples
 * come first, then Wörter's order, at most `SENTENCES_PER_CARD_WORD`.
 */
export class PayloadSharedSentences implements SharedSentencesPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findSentences({ cardWordIds, hideVulgarAndOffensiveWords, learning, linkedPairs, shownIds, vocabulary }: SentenceQuery) {
    if (cardWordIds.length === 0) return { sentences: [], shown: [], words: [] }
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // JSON parameters: drizzle would expand a JS array into one parameter per element.
    const cardWords = JSON.stringify(
      cardWordIds.map((wordId) => ({
        // The partners #25 links it to, among the words being learnt.
        linked: [...learning].filter((partner) => linkedPairs.has(pairKey(wordId, partner))),
        word: Number(wordId),
      })),
    )
    const vocabularyIds = JSON.stringify([...vocabulary])
    const learningIds = JSON.stringify([...learning])
    const hiddenLabels = JSON.stringify(hideVulgarAndOffensiveWords ? hiddenUsageLabels : [])
    const edges = `^${SENTENCE_SPACE}+|${SENTENCE_SPACE}+$`
    const spaces = `${SENTENCE_SPACE}+`

    // The plan's estimated cost (a GIN lookup per card word, each sentence's
    // tokens checked) sets off JIT compilation, which on the full import took
    // longer than the query itself (350 of 550 ms): it is off for this query.
    //
    // Everything that makes a sentence no candidate is decided before the
    // limit per card word, so it can't crowd out one that is: a token outside
    // the vocabulary, a hidden word, two or more other words being learnt, the
    // same sentence again (`sentenceIdentity`, the same normalisation). The
    // rank is `candidateSentences`': shared with a linked partner, shared,
    // plain; the word's own examples first; Wörter's order; id.
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL jit = off`)
      return tx.execute(sql`
      WITH card_words AS (
        SELECT (value->>'word')::integer AS "word_id",
          jsonb_build_array(jsonb_build_object('word', (value->>'word')::integer)) AS "pattern",
          ARRAY(SELECT jsonb_array_elements_text(value->'linked')::integer) AS "linked"
        FROM jsonb_array_elements(${cardWords}::jsonb)
      ),
      vocabulary AS (
        SELECT DISTINCT value::integer AS "word_id" FROM jsonb_array_elements_text(${vocabularyIds}::jsonb)
      ),
      learning AS (
        SELECT DISTINCT value::integer AS "word_id" FROM jsonb_array_elements_text(${learningIds}::jsonb)
      ),
      hidden_labels AS (
        SELECT value AS "label" FROM jsonb_array_elements_text(${hiddenLabels}::jsonb)
      ),
      hidden AS (
        SELECT l."parent_id" AS "word_id" FROM "words_usage_labels" l
        WHERE l."value"::text IN (SELECT "label" FROM hidden_labels)
        UNION
        SELECT m."_parent_id" FROM "words_meanings" m
        JOIN "words_meanings_usage_labels" l ON l."parent_id" = m."id"
        WHERE l."value"::text IN (SELECT "label" FROM hidden_labels)
      ),
      matched AS (
        SELECT c."word_id" AS "card_word", e."id", e."order", (e."word_id" = c."word_id") AS "own",
          CASE WHEN o."others" = 0 THEN 2 WHEN o."partner" = ANY (c."linked") THEN 0 ELSE 1 END AS "class",
          regexp_replace(
            regexp_replace(normalize(coalesce(e."german_sentence", ''), NFC), ${edges}, '', 'g'),
            ${spaces}, ' ', 'g'
          ) AS "identity"
        FROM card_words c
        JOIN "examples" e ON e."token_links" @> c."pattern"
        CROSS JOIN LATERAL (
          SELECT count(DISTINCT l."word_id") AS "others", min(l."word_id") AS "partner"
          FROM jsonb_array_elements(e."token_links") token
          JOIN learning l ON l."word_id"::text = token->>'word'
          WHERE l."word_id" <> c."word_id"
        ) o
        WHERE e."_status" = 'published' AND e."lifecycle_status" = 'active'
          AND e."kind" <> 'news-sentence'
          AND o."others" <= 1
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(e."token_links") token
            WHERE NOT EXISTS (
              SELECT 1 FROM vocabulary v WHERE v."word_id"::text = token->>'word'
            )
          )
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(e."token_links") token
            JOIN hidden h ON h."word_id"::text = token->>'word'
          )
      ),
      sentences AS (
        SELECT DISTINCT ON ("card_word", "identity") *
        FROM matched
        ORDER BY "card_word", "identity", "class", "own" DESC, "order" NULLS LAST, "id"
      ),
      ranked AS (
        SELECT "id", row_number() OVER (
          PARTITION BY "card_word"
          ORDER BY "class", "own" DESC, "order" NULLS LAST, "id"
        ) AS "rank"
        FROM sentences
      )
      SELECT e."id", e."german_sentence", e."english_translation", e."kind"::text AS "kind",
        -- Past Payload's access rules, so the gate is here: reviewed Bangla only (#43).
        CASE WHEN e."review_bangla_reviewed" THEN e."bangla_translation" END AS "bangla_translation",
        e."meaning_id", e."order", e."token_links", e."word_id"
      FROM "examples" e
      WHERE e."id" IN (SELECT "id" FROM ranked WHERE "rank" <= ${SENTENCES_PER_CARD_WORD})
      ORDER BY e."id"
    `)
    })

    const sentences = ((result.rows ?? []) as SentenceRow[]).map(
      (row): SharedSentence => ({
        ...(row.bangla_translation?.trim() ? { banglaTranslation: row.bangla_translation.trim() } : {}),
        englishTranslation: row.english_translation,
        germanSentence: row.german_sentence ?? '',
        id: row.id,
        kind: row.kind,
        meaningId: row.meaning_id,
        order: row.order === null ? null : Number(row.order),
        ownerWordId: row.word_id,
        tokenLinks: (row.token_links ?? []).map(({ end, start, word }) => ({ end, start, word: word ?? null })),
      }),
    )
    const linked = [
      ...new Set(sentences.flatMap((sentence) => sentence.tokenLinks.flatMap((token) => token.word ?? []))),
    ]
    const words = await new SentenceWordRepository((ids) => findStoredSentenceWords(ids, this.payload)).findByIDs(
      linked,
    )
    return { sentences, shown: await this.findTexts(shownIds), words }
  }

  /** The text of these examples (shown today, or a card's last), by primary key; skipped when none. */
  private async findTexts(ids: readonly ExampleId[]): Promise<SentenceText[]> {
    if (ids.length === 0) return []
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'examples',
      depth: 0,
      limit: ids.length,
      overrideAccess: true,
      pagination: false,
      select: { germanSentence: true },
      where: { id: { in: ids.map(Number) } },
    })
    return (docs as { germanSentence?: null | string; id: number }[]).map(({ germanSentence, id }) => ({
      germanSentence: germanSentence ?? '',
      id,
    }))
  }
}
