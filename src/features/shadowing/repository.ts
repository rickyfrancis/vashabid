import { sql } from '@payloadcms/db-postgres/drizzle'

import type { SentenceToken } from '@/features/learning/comprehensible'
import type { ActingLearner } from '@/features/learning/repository'
import type { LearnerId } from '@/features/learning/types'
import { hiddenUsageLabels } from '@/features/learning-options/hidden-words'
import type { Day } from '@/features/progress/review-days'
import type { ShadowedDay, ShadowedDaysPort } from '@/features/progress/types'
import { sentenceRecordingSelect, toSentenceRecording } from '@/features/recordings/sentence-recording'
import { cleanText } from '@/lib/content'
import { reviewedBangla } from '@/lib/content/reviewed-bangla'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { parseSentenceRef, type RecordedSentence, type SentenceRef, type SentenceSource } from './choice'
import type { ShadowingRating } from './ratings'
import type { ShadowedSentence, ShadowedSentencesPort, ShadowingSentence, ShadowingSentencesPort } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

const drizzleOf = (payload: Awaited<ReturnType<typeof getPayloadClient>>) =>
  (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle

type RecordedRow = {
  batch: null | number | string
  german_sentence: string
  id: number
  order: null | number | string
  own_word: null | number
  rank: null | number | string
  source: SentenceSource
  token_links: null | SentenceToken[]
}

const numberOf = (value: null | number | string) => (value === null ? null : Number(value))

/**
 * The sentences shadowing plays, from the examples (of published, active
 * words and grammar topics) and the reading pool. Choosing a session takes
 * one query over the recorded ones (about 5,800 in the full import), one for
 * the hidden words if the learner hides them, and one per source for the
 * texts of those chosen.
 */
export class PayloadShadowingSentences implements ShadowingSentencesPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findRecorded(): Promise<RecordedSentence[]> {
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      SELECT 'example' AS "source", e."id", e."german_sentence", e."order", e."token_links",
        w."id" AS "own_word", w."batch", w."rank"
      FROM "examples" e
      LEFT JOIN "words" w ON w."id" = e."word_id" AND w."_status" = 'published' AND w."lifecycle_status" = 'active'
      LEFT JOIN "grammar_topics" g ON g."id" = e."grammar_topic_id" AND g."_status" = 'published' AND g."lifecycle_status" = 'active'
      WHERE e."has_recording" AND e."_status" = 'published' AND e."lifecycle_status" = 'active'
        AND e."german_sentence" IS NOT NULL AND (w."id" IS NOT NULL OR g."id" IS NOT NULL)
      UNION ALL
      SELECT 'reading', r."id", r."german_sentence", r."order", r."token_links", NULL, r."batch", NULL
      FROM "reading_pool" r
      WHERE btrim(r."recording_url") <> '' AND r."_status" = 'published' AND r."lifecycle_status" = 'active'
        AND r."german_sentence" IS NOT NULL
    `)
    return ((rows ?? []) as RecordedRow[]).map((row) => ({
      batch: numberOf(row.batch),
      germanSentence: row.german_sentence,
      id: row.id,
      order: numberOf(row.order),
      ownWord: row.own_word,
      rank: numberOf(row.rank),
      source: row.source,
      tokens: row.token_links ?? [],
    }))
  }

  /** `isHiddenWord`, for every word: archived ones too, as on the word page. */
  async findHiddenWords(): Promise<ReadonlySet<number>> {
    const labels = sql.join(
      hiddenUsageLabels.map((label) => sql`${label}`),
      sql`, `,
    )
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      SELECT l."parent_id" AS "word_id" FROM "words_usage_labels" l WHERE l."value"::text IN (${labels})
      UNION
      SELECT m."_parent_id" FROM "words_meanings" m
      JOIN "words_meanings_usage_labels" l ON l."parent_id" = m."id"
      WHERE l."value"::text IN (${labels})
    `)
    return new Set(((rows ?? []) as { word_id: number }[]).map((row) => row.word_id))
  }

  async findByRefs(refs: readonly SentenceRef[]): Promise<ShadowingSentence[]> {
    const named = refs.flatMap((ref) => parseSentenceRef(ref) ?? [])
    const [examples, readings] = await Promise.all([this.find('example', named), this.find('reading', named)])
    return [...examples, ...readings]
  }

  private async find(source: SentenceSource, named: { id: number; source: SentenceSource }[]): Promise<ShadowingSentence[]> {
    const ids = named.filter((sentence) => sentence.source === source).map(({ id }) => id)
    if (ids.length === 0) return []

    const payload = await this.payload()
    const isShown = (owner: string) => ({
      and: [{ [`${owner}._status`]: { equals: 'published' } }, { [`${owner}.lifecycleStatus`]: { equals: 'active' } }],
    })
    const { docs } = await payload.find({
      collection: source === 'example' ? 'examples' : 'reading-pool',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      // The read gate sees only what is selected (#43).
      select: { bangla: true, english: true, germanSentence: true, review: { banglaReviewed: true }, ...sentenceRecordingSelect },
      where: {
        and: [
          { id: { in: ids } },
          { _status: { equals: 'published' } },
          { lifecycleStatus: { equals: 'active' } },
          ...(source === 'example' ? [{ or: [isShown('word'), isShown('grammarTopic')] }] : []),
        ],
      },
    })
    return docs.flatMap((doc) => {
      const germanSentence = cleanText(doc.germanSentence)
      const { recordingCredit, recordingUrl } = toSentenceRecording(doc)
      if (!germanSentence || !recordingUrl) return []
      return {
        germanSentence,
        recordingCredit,
        recordingUrl,
        ref: `${source}-${doc.id}` as const,
        // Without reviewed Bangla the English one stands in, marked as such.
        translation: { bangla: reviewedBangla(doc, doc.bangla?.translation), english: cleanText(doc.english?.translation) },
      }
    })
  }
}

/**
 * A learner's shadowed sentences in Payload, for the signed-in learner only.
 * Learners cannot write them through the API, so the server writes them for
 * the learner `own` checked.
 */
export class PayloadShadowedSentences implements ShadowedDaysPort, ShadowedSentencesPort {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): number {
    if (String(learnerId) !== String(this.learner.id)) {
      throw new Error("Refusing to touch another learner's shadowed sentences")
    }
    return Number(learnerId)
  }

  async findLastDays(learnerId: LearnerId): Promise<Map<string, Day>> {
    const learner = this.own(learnerId)
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      SELECT "sentence", to_char(max("day") AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "day"
      FROM "shadowed_sentences" WHERE "learner_id" = ${learner} GROUP BY "sentence"
    `)
    return new Map(((rows ?? []) as { day: Day; sentence: string }[]).map(({ day, sentence }) => [sentence, day]))
  }

  async findShadowedDays(learnerId: LearnerId, since: Day): Promise<ShadowedDay[]> {
    const learner = this.own(learnerId)
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      SELECT to_char("day" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "day", count(*) AS "sentences"
      FROM "shadowed_sentences" WHERE "learner_id" = ${learner} AND "day" >= ${`${since}T00:00:00.000Z`}::timestamptz
      GROUP BY 1 ORDER BY 1
    `)
    return ((rows ?? []) as { day: Day; sentences: number | string }[]).map(({ day, sentences }) => ({ day, sentences: Number(sentences) }))
  }

  async rate(learnerId: LearnerId, record: number, rating: ShadowingRating): Promise<boolean> {
    const learner = this.own(learnerId)
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      UPDATE "shadowed_sentences" SET "rating" = ${rating}::"enum_shadowed_sentences_rating", "updated_at" = now()
      WHERE "id" = ${record} AND "learner_id" = ${learner} RETURNING "id"
    `)
    return (rows ?? []).length > 0
  }

  /**
   * One `INSERT … ON CONFLICT`: two requests at once meet the unique index on
   * learner, sentence and day, and one record stays.
   */
  async save(learnerId: LearnerId, { day, sentence }: ShadowedSentence, rating: null | ShadowingRating): Promise<number> {
    const learner = this.own(learnerId)
    const { rows } = await drizzleOf(await this.payload()).execute(sql`
      INSERT INTO "shadowed_sentences" ("learner_id", "sentence", "day", "rating", "updated_at", "created_at")
      VALUES (${learner}, ${sentence}, ${`${day}T00:00:00.000Z`}::timestamptz, ${rating}::"enum_shadowed_sentences_rating", now(), now())
      ON CONFLICT ("learner_id", "sentence", "day") DO UPDATE
      SET "rating" = coalesce(EXCLUDED."rating", "shadowed_sentences"."rating"), "updated_at" = now()
      RETURNING "id"
    `)
    return Number((rows as { id: number }[])[0].id)
  }
}
