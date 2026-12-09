import type { ExerciseResult as StoredResultDocument } from '@payload-types'
import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ExerciseGrading } from '@/features/grammar/exercises/model'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type {
  ExerciseAttempt,
  GrammarIndexPort,
  GrammarIndexTopic,
  GrammarProgressPort,
  IndexExercise,
  IndexSentence,
  StoredExerciseResult,
  TopicId,
} from './grammar-path-types'
import type { ActingLearner } from './repository'
import type { LearnerId } from './types'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

type TopicRow = { first_batch: null | number | string; id: number; prerequisites: null | number[] }
type SentenceRow = { id: number; topic_ids: number[]; word_ids: null | number[] }
type ExerciseRow = { grading: ExerciseGrading; id: number; topic_id: number }

/**
 * The grammar side of the content index: every published, active grammar
 * topic with its prerequisites, the sentences labelled with it (its own
 * grammar examples and the word examples Wörter finds it in, #31) as the
 * words their token links point at (#24), and its exercises. Three plain
 * queries: the full import labels about 55,000 sentences, which through
 * Payload's find would take seconds. A sentence's words are read once, with
 * the topics it is labelled with; unlinked tokens (`word` null) are left out.
 */
export class PayloadGrammarIndex implements GrammarIndexPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findTopics(): Promise<GrammarIndexTopic[]> {
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle

    const topicRows = await db.execute(sql`
      SELECT t."id", t."first_batch",
        (SELECT array_agg(r."grammar_topics_id" ORDER BY r."order")
          FROM "grammar_topics_rels" r
          WHERE r."parent_id" = t."id" AND r."path" = 'prerequisites' AND r."grammar_topics_id" IS NOT NULL
        ) AS "prerequisites"
      FROM "grammar_topics" t
      WHERE t."_status" = 'published' AND t."lifecycle_status" = 'active'
      ORDER BY t."order" NULLS LAST, t."id"
    `)
    const sentenceRows = await db.execute(sql`
      WITH "labelled" AS (
        SELECT r."parent_id" AS "example_id", r."grammar_topics_id" AS "topic_id"
          FROM "examples_rels" r
          WHERE r."path" = 'grammarTopics' AND r."grammar_topics_id" IS NOT NULL
        UNION
        SELECT e."id", e."grammar_topic_id" FROM "examples" e WHERE e."grammar_topic_id" IS NOT NULL
      )
      SELECT e."id",
        array_agg(DISTINCT l."topic_id") AS "topic_ids",
        (SELECT array_agg(DISTINCT (token->>'word')::integer)
          FROM jsonb_array_elements(COALESCE(e."token_links", '[]'::jsonb)) AS token
          WHERE jsonb_typeof(token->'word') = 'number'
        ) AS "word_ids"
      FROM "labelled" l
      JOIN "examples" e ON e."id" = l."example_id"
      WHERE e."_status" = 'published' AND e."lifecycle_status" = 'active'
      GROUP BY e."id"
      ORDER BY e."id"
    `)
    const exerciseRows = await db.execute(sql`
      SELECT x."id", x."topic_id", x."grading" FROM "grammar_exercises" x
      WHERE x."_status" = 'published' AND x."lifecycle_status" = 'active' AND x."topic_id" IS NOT NULL
      ORDER BY x."order", x."id"
    `)

    const sentencesOf = new Map<number, IndexSentence[]>()
    for (const row of (sentenceRows.rows ?? []) as SentenceRow[]) {
      const sentence: IndexSentence = { id: Number(row.id), wordIds: (row.word_ids ?? []).map(Number) }
      for (const topicId of row.topic_ids ?? []) {
        sentencesOf.set(Number(topicId), [...(sentencesOf.get(Number(topicId)) ?? []), sentence])
      }
    }
    const exercisesOf = new Map<number, IndexExercise[]>()
    for (const row of (exerciseRows.rows ?? []) as ExerciseRow[]) {
      const topicId = Number(row.topic_id)
      exercisesOf.set(topicId, [...(exercisesOf.get(topicId) ?? []), { grading: row.grading, id: Number(row.id) }])
    }

    return ((topicRows.rows ?? []) as TopicRow[]).map((row) => ({
      exercises: exercisesOf.get(Number(row.id)) ?? [],
      firstBatch: row.first_batch === null ? null : Number(row.first_batch),
      id: Number(row.id),
      prerequisites: (row.prerequisites ?? []).map(Number),
      sentences: sentencesOf.get(Number(row.id)) ?? [],
    }))
  }
}

type ResultDocument = Pick<StoredResultDocument, 'answeredAt' | 'attempts' | 'correct' | 'exercise' | 'grading'> & {
  id: number
}

const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

/** One answer as the collection stores it. */
function outcomeOf(attempt: ExerciseAttempt, at: Date) {
  return attempt.grading === 'exact'
    ? {
        answeredAt: at.toISOString(),
        correct: attempt.correct,
        itemsRight: attempt.items.filter(Boolean).length,
        itemsTotal: attempt.items.length,
      }
    : { answeredAt: at.toISOString(), correct: false, itemsRight: null, itemsTotal: null }
}

/**
 * A learner's exercise results and done marks in Payload, for one signed-in
 * learner, through the Local API under their own access. The owner is left
 * out of every write: the collections stamp the requester.
 */
export class PayloadGrammarProgress implements GrammarProgressPort {
  constructor(
    private readonly user: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): void {
    if (String(learnerId) !== String(this.user.id)) {
      throw new Error("Refusing to touch another learner's grammar progress")
    }
  }

  private access() {
    return { overrideAccess: false, user: this.user as never }
  }

  async findResults(learnerId: LearnerId): Promise<StoredExerciseResult[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'exercise-results',
      depth: 0,
      pagination: false,
      select: { answeredAt: true, attempts: { id: true }, correct: true, exercise: true, grading: true },
      where: { learner: { equals: learnerId } },
      ...this.access(),
    })
    return (docs as ResultDocument[]).map((document) => ({
      answeredAt: new Date(document.answeredAt),
      attempts: Math.max(document.attempts?.length ?? 0, 1),
      correct: document.grading === 'exact' ? document.correct === true : null,
      exerciseId: idOf(document.exercise),
      grading: document.grading,
    }))
  }

  async saveAttempt(learnerId: LearnerId, attempt: ExerciseAttempt, at: Date): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'exercise-results',
      depth: 0,
      limit: 1,
      select: { attempts: true },
      where: { and: [{ learner: { equals: learnerId } }, { exercise: { equals: attempt.exerciseId } }] },
      ...this.access(),
    })
    const existing = docs[0] as Pick<ResultDocument, 'attempts' | 'id'> | undefined
    const outcome = outcomeOf(attempt, at)

    if (!existing) {
      await payload.create({
        collection: 'exercise-results',
        // `learner` is left out on purpose: the collection stamps the requester.
        data: { ...outcome, attempts: [outcome], exercise: Number(attempt.exerciseId), grading: attempt.grading } as never,
        ...this.access(),
      })
      return
    }
    await payload.update({
      collection: 'exercise-results',
      data: { ...outcome, attempts: [...(existing.attempts ?? []), outcome], grading: attempt.grading } as never,
      id: existing.id,
      ...this.access(),
    })
  }

  async findDoneMarks(learnerId: LearnerId): Promise<TopicId[]> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'grammar-done-marks',
      depth: 0,
      pagination: false,
      select: { topic: true },
      where: { and: [{ learner: { equals: learnerId } }, { done: { equals: true } }] },
      ...this.access(),
    })
    return (docs as { topic: number | { id: number } }[]).map((document) => idOf(document.topic))
  }

  async setDoneMark(learnerId: LearnerId, topicId: TopicId, done: boolean): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'grammar-done-marks',
      depth: 0,
      limit: 1,
      select: { done: true },
      where: { and: [{ learner: { equals: learnerId } }, { topic: { equals: topicId } }] },
      ...this.access(),
    })
    const existing = docs[0] as { id: number } | undefined
    if (existing) {
      await payload.update({ collection: 'grammar-done-marks', data: { done }, id: existing.id, ...this.access() })
    } else if (done) {
      await payload.create({
        collection: 'grammar-done-marks',
        // `learner` is left out on purpose: the collection stamps the requester.
        data: { done, topic: Number(topicId) } as never,
        ...this.access(),
      })
    }
  }
}
