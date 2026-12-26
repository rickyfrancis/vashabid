import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ExamTopic } from '@/features/exam/parts'
import type { ExamKey } from '@/features/exams/registry'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ExamWordsPort, ListWord, ListWordCard } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/** An entry of the exam that counts: on the list now, and matched to a word learners see. */
const isListWordOf = (exam: ExamKey) => sql`
  e."exam" = ${exam} AND e."lifecycle_status" = 'active' AND e."_status" = 'published'
  AND w."_status" = 'published' AND w."lifecycle_status" = 'active'`

/** The exam topics of the entry `e`. */
const topicsOfEntry = sql`ARRAY(SELECT t."value"::text FROM "exam_list_entries_topics" t WHERE t."parent_id" = e."id" ORDER BY t."order")`

/**
 * The exam word list as the exam area reads it (#145), straight from the tables: the site reads it itself, as it reads
 * exam tasks; learners can't list it through the API (ADR 0008).
 */
export class PayloadExamWords implements ExamWordsPort {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  private async rows<Row>(query: unknown): Promise<Row[]> {
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    return ((await db.execute(query)).rows ?? []) as Row[]
  }

  async findListWords(): Promise<ListWord[]> {
    const rows = await this.rows<{ topics: ExamTopic[]; word_id: number }>(sql`
      SELECT e."word_id", ${topicsOfEntry} AS "topics"
      FROM "exam_list_entries" e JOIN "words" w ON w."id" = e."word_id"
      WHERE ${isListWordOf(this.exam)}
    `)
    // Two entries can name one word (a doubt settled twice): its topics are those of both.
    const byWord = new Map<number, Set<ExamTopic>>()
    for (const { topics, word_id } of rows) {
      byWord.set(word_id, new Set([...(byWord.get(word_id) ?? []), ...topics]))
    }
    return [...byWord].map(([wordId, topics]) => ({ topics: [...topics], wordId }))
  }

  /** The topics the list gives one word, in no particular order; null when the word is not on the list. */
  async findTopicsOf(slug: string): Promise<ExamTopic[] | null> {
    const rows = await this.rows<{ topics: ExamTopic[] }>(sql`
      SELECT ${topicsOfEntry} AS "topics"
      FROM "exam_list_entries" e JOIN "words" w ON w."id" = e."word_id"
      WHERE w."slug" = ${slug} AND ${isListWordOf(this.exam)}
    `)
    return rows.length > 0 ? [...new Set(rows.flatMap(({ topics }) => topics))] : null
  }

  async findListWordIds(): Promise<number[]> {
    const rows = await this.rows<{ id: number }>(sql`
      SELECT DISTINCT w."id", w."rank" FROM "exam_list_entries" e JOIN "words" w ON w."id" = e."word_id"
      WHERE ${isListWordOf(this.exam)}
      ORDER BY w."rank" ASC NULLS LAST, w."id" ASC
    `)
    return rows.map(({ id }) => id)
  }

  async findWordCards(ids: readonly number[]): Promise<ListWordCard[]> {
    if (ids.length === 0) return []
    const rows = await this.rows<{ bangla: null | string; english: null | string; headword: string; id: number; slug: string }>(sql`
      SELECT w."id", w."headword", w."slug",
        (SELECT btrim(m."meaning") FROM "words_english_meanings" m WHERE m."_parent_id" = w."id" AND btrim(m."meaning") <> '' ORDER BY m."_order" LIMIT 1) AS "english",
        CASE WHEN w."review_bangla_reviewed" THEN
          (SELECT btrim(m."meaning") FROM "words_bangla_meanings" m WHERE m."_parent_id" = w."id" AND btrim(m."meaning") <> '' ORDER BY m."_order" LIMIT 1)
        END AS "bangla"
      FROM "words" w
      WHERE w."id" IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    `)
    const byId = new Map(rows.map((row) => [row.id, row]))
    return ids.flatMap((id) => {
      const row = byId.get(id)
      return row ? [{ bangla: row.bangla, english: row.english, headword: row.headword, id: row.id, slug: row.slug }] : []
    })
  }
}
