import { sql } from '@payloadcms/db-postgres/drizzle'

import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import type { WordType } from '@/features/words/constants'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { PlacementWord } from './placement-question'
import type { PlacementBatch } from './placement-test'
import type { PlacementWordsPort } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

type WordRow = {
  batch: number | string
  headword: string
  id: number
  meanings: string[]
  rank: number | string
  word_type: WordType
}

const hiddenLabels = sql`(${sql.join(
  hiddenUsageLabels.map((label) => sql`${label}`),
  sql`, `,
)})`

/** What every visitor may read, in a batch: the words a starting batch counts. */
const isListed = sql`
  w."_status" = 'published' AND w."lifecycle_status" = 'active'
  AND w."batch" IS NOT NULL AND w."rank" IS NOT NULL`

/**
 * Which listed words the test may ask: not vulgar or offensive, as a word or in
 * one meaning (the rule of `isHiddenWord`), and with a first English meaning, the
 * one shown as its option, that its spelling does not give away (das Hotel).
 */
const isAskable = sql`
  EXISTS (
    SELECT 1 FROM "words_english_meanings" e
    WHERE e."_parent_id" = w."id" AND e."_order" = 1
      AND btrim(e."meaning") <> '' AND lower(btrim(e."meaning")) <> lower(btrim(w."lemma"))
  )
  AND NOT EXISTS (
    SELECT 1 FROM "words_usage_labels" l
    WHERE l."parent_id" = w."id" AND l."value"::text IN ${hiddenLabels}
  )
  AND NOT EXISTS (
    SELECT 1 FROM "words_meanings" m
    JOIN "words_meanings_usage_labels" l ON l."parent_id" = m."id"
    WHERE m."_parent_id" = w."id" AND l."value"::text IN ${hiddenLabels}
  )`

/** The word itself and every public one written alike (sein: be, his): the learner sees no difference. */
const isWrittenAlike = sql`
  h."headword" = w."headword" AND h."_status" = 'published' AND h."lifecycle_status" = 'active'`

/**
 * A word's English meanings, its own first, then the terms of its single
 * meanings: everything a wrong option must not mean.
 */
const wordFields = sql`
  w."id", w."batch", w."rank", w."headword", w."word_type",
  ARRAY(
    SELECT btrim(e."meaning") FROM "words" h
    JOIN "words_english_meanings" e ON e."_parent_id" = h."id"
    WHERE ${isWrittenAlike} AND btrim(e."meaning") <> ''
    ORDER BY h."id" <> w."id", h."id", e."_order"
  ) || ARRAY(
    SELECT btrim(t."term") FROM "words" h
    JOIN "words_meanings" m ON m."_parent_id" = h."id"
    JOIN "words_meanings_english_terms" t ON t."_parent_id" = m."id"
    WHERE ${isWrittenAlike} AND btrim(t."term") <> ''
    ORDER BY h."id" <> w."id", h."id", m."_order", t."_order"
  ) AS "meanings"`

/**
 * The placement test's words, read straight from the tables and only around
 * the question: through Payload's find the full list takes seconds.
 */
export class PayloadPlacementWords implements PlacementWordsPort {
  constructor(private readonly payload = getPayloadClient) {}

  private async rows<Row>(query: unknown): Promise<Row[]> {
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    return ((await db.execute(query)).rows ?? []) as Row[]
  }

  private async words(query: unknown): Promise<PlacementWord[]> {
    const rows = await this.rows<WordRow>(query)
    return rows.map((row) => ({
      batch: Number(row.batch),
      headword: row.headword,
      id: row.id,
      meanings: [...new Set(row.meanings)],
      rank: Number(row.rank),
      wordType: row.word_type,
    }))
  }

  async findBatches(): Promise<PlacementBatch[]> {
    // Counted apart and joined: as a FILTER, the conditions run word by word, four times as slow.
    const rows = await this.rows<Record<'askable' | 'batch' | 'words', number | string>>(sql`
      WITH askable AS (
        SELECT w."batch", count(*) AS "count" FROM "words" w
        WHERE ${isListed} AND ${isAskable}
        GROUP BY w."batch"
      )
      SELECT w."batch", count(*) AS "words", coalesce(max(askable."count"), 0) AS "askable"
      FROM "words" w LEFT JOIN askable ON askable."batch" = w."batch"
      WHERE ${isListed}
      GROUP BY w."batch"
      ORDER BY w."batch"
    `)
    return rows.map(({ askable, batch, words }) => ({
      askable: Number(askable),
      batch: Number(batch),
      words: Number(words),
    }))
  }

  findBatchWords(batch: number): Promise<PlacementWord[]> {
    return this.words(sql`
      SELECT ${wordFields} FROM "words" w
      WHERE w."batch" = ${batch} AND ${isListed} AND ${isAskable}
    `)
  }

  async findByIds(ids: readonly number[]): Promise<PlacementWord[]> {
    if (ids.length === 0) return []
    return this.words(sql`
      SELECT ${wordFields} FROM "words" w
      WHERE w."id" IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) AND ${isListed} AND ${isAskable}
    `)
  }

  findNear(
    { id, rank, wordType }: PlacementWord,
    { limit, sameType }: { limit: number; sameType: boolean },
  ): Promise<PlacementWord[]> {
    const others = sql`${isListed} AND w."id" <> ${id} ${
      sameType ? sql`AND w."word_type"::text = ${wordType}` : sql``
    } AND ${isAskable}`
    // From the rank outwards both ways, each along the index on the rank.
    return this.words(sql`
      WITH near AS (
        (SELECT w."id", w."rank" FROM "words" w
          WHERE w."rank" >= ${rank} AND ${others} ORDER BY w."rank" LIMIT ${limit})
        UNION
        (SELECT w."id", w."rank" FROM "words" w
          WHERE w."rank" < ${rank} AND ${others} ORDER BY w."rank" DESC LIMIT ${limit})
      )
      SELECT ${wordFields} FROM near JOIN "words" w ON w."id" = near."id"
      ORDER BY abs(near."rank" - ${rank}), near."rank"
      LIMIT ${limit}
    `)
  }
}
