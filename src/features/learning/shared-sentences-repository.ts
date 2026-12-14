import { sql } from '@payloadcms/db-postgres/drizzle'

import { findStoredSentenceWords, SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ExampleId } from './review-types'
import type { SentenceText, SharedSentence, SharedSentencesPort } from './shared-sentences'
import type { WordId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
  transaction<T>(run: (tx: DrizzleExecutor) => Promise<T>): Promise<T>
}

type SentenceRow = {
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

  async findSentences(
    cardWordIds: readonly WordId[],
    knownWordIds: ReadonlySet<number>,
    shownIds: readonly ExampleId[] = [],
  ) {
    if (cardWordIds.length === 0) return { sentences: [], shown: [], words: [] }
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    // JSON parameters: drizzle would expand a JS array into one parameter per element.
    const cardWords = JSON.stringify(cardWordIds.map((wordId) => [{ word: Number(wordId) }]))
    const vocabulary = JSON.stringify([...knownWordIds])

    // The plan's estimated cost (a GIN lookup per card word, each sentence's
    // tokens checked) sets off JIT compilation, which on the full import took
    // longer than the query itself (350 of 550 ms): it is off for this query.
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL jit = off`)
      return tx.execute(sql`
      WITH card_words AS (
        SELECT value AS "pattern", (value->0->>'word')::integer AS "word_id"
        FROM jsonb_array_elements(${cardWords}::jsonb)
      ),
      vocabulary AS (
        SELECT DISTINCT value::integer AS "word_id" FROM jsonb_array_elements_text(${vocabulary}::jsonb)
      ),
      ranked AS (
        SELECT e."id", row_number() OVER (
          PARTITION BY c."word_id"
          ORDER BY (e."word_id" = c."word_id") DESC, e."order" NULLS LAST, e."id"
        ) AS "rank"
        FROM card_words c
        JOIN "examples" e ON e."token_links" @> c."pattern"
        WHERE e."_status" = 'published' AND e."lifecycle_status" = 'active'
          AND e."kind" <> 'news-sentence'
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(e."token_links") token
            WHERE NOT EXISTS (
              SELECT 1 FROM vocabulary v WHERE v."word_id"::text = token->>'word'
            )
          )
      )
      SELECT e."id", e."german_sentence", e."english_translation", e."kind"::text AS "kind",
        e."meaning_id", e."order", e."token_links", e."word_id"
      FROM "examples" e
      WHERE e."id" IN (SELECT "id" FROM ranked WHERE "rank" <= ${SENTENCES_PER_CARD_WORD})
      ORDER BY e."id"
    `)
    })

    const sentences = ((result.rows ?? []) as SentenceRow[]).map(
      (row): SharedSentence => ({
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
