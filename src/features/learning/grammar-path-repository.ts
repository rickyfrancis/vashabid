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
type SentenceRow = { grammar_topic_id: null | number; id: number; topic_ids: null | number[]; word_ids: null | number[] }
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
    // A grammar example carries its own topic among "grammar topics in it" (#31); its owner topic is read too.
    const sentenceRows = await db.execute(sql`
      SELECT e."id", e."grammar_topic_id",
        (SELECT array_agg(r."grammar_topics_id") FROM "examples_rels" r
          WHERE r."parent_id" = e."id" AND r."path" = 'grammarTopics' AND r."grammar_topics_id" IS NOT NULL
        ) AS "topic_ids",
        jsonb_path_query_array(COALESCE(e."token_links", '[]'::jsonb), '$[*].word ? (@.type() == "number")') AS "word_ids"
      FROM "examples" e
      WHERE e."_status" = 'published' AND e."lifecycle_status" = 'active'
        AND (
          e."grammar_topic_id" IS NOT NULL
          OR EXISTS (SELECT 1 FROM "examples_rels" r WHERE r."parent_id" = e."id" AND r."path" = 'grammarTopics')
        )
      ORDER BY e."id"
    `)
    const exerciseRows = await db.execute(sql`
      SELECT x."id", x."topic_id", x."grading" FROM "grammar_exercises" x
      WHERE x."_status" = 'published' AND x."lifecycle_status" = 'active' AND x."topic_id" IS NOT NULL
      ORDER BY x."order", x."id"
    `)

    const sentencesOf = new Map<number, IndexSentence[]>()
    for (const row of (sentenceRows.rows ?? []) as SentenceRow[]) {
      const sentence: IndexSentence = { id: Number(row.id), wordIds: [...new Set((row.word_ids ?? []).map(Number))] }
      const topicIds = new Set([...(row.topic_ids ?? []), ...(row.grammar_topic_id === null ? [] : [row.grammar_topic_id])])
      for (const topicId of [...topicIds].map(Number)) {
        const list = sentencesOf.get(topicId)
        if (list) list.push(sentence)
        else sentencesOf.set(topicId, [sentence])
      }
    }
    const exercisesOf = new Map<number, IndexExercise[]>()
    for (const row of (exerciseRows.rows ?? []) as ExerciseRow[]) {
      const topicId = Number(row.topic_id)
      const list = exercisesOf.get(topicId)
      const exercise = { grading: row.grading, id: Number(row.id) }
      if (list) list.push(exercise)
      else exercisesOf.set(topicId, [exercise])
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

/**
 * The grammar index, read once per time to live and shared by every request
 * of the process: it is the same for every learner and changes only with a
 * Wörter import or an editor's save, while reading it takes about a second
 * on the full import (55,000 labelled sentences). Concurrent requests share
 * one read; a failed read is not kept.
 */
export class CachedGrammarIndex implements GrammarIndexPort {
  private cached: { at: number; topics: Promise<GrammarIndexTopic[]> } | null = null

  constructor(
    private readonly inner: GrammarIndexPort,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  findTopics(): Promise<GrammarIndexTopic[]> {
    const now = this.now()
    if (this.cached && now - this.cached.at < this.ttlMs) return this.cached.topics

    const topics = this.inner.findTopics()
    const entry = { at: now, topics }
    this.cached = entry
    topics.catch(() => {
      if (this.cached === entry) this.cached = null
    })
    return topics
  }
}

type ResultDocument = Pick<StoredResultDocument, 'answeredAt' | 'attempts' | 'correct' | 'exercise' | 'grading'> & {
  id: number
}

const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

/** One answer as the collection stores it. */
interface TransactionalDrizzle {
  transaction<T>(work: (tx: { execute(query: unknown): Promise<{ rows?: unknown[] }> }) => Promise<T>): Promise<T>
}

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
 * learner. Reads go through the Local API under their own access; writes are
 * the server's (learners have no write access through the API), for this
 * learner only (`own`).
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

  /**
   * The attempt and the latest result, in one transaction of plain SQL:
   *
   * 1. The result's row is made if the learner has none for this exercise
   *    (of two first attempts at once, the second waits on the unique
   *    learner + exercise index, then finds it).
   * 2. `SELECT … FOR UPDATE` holds it, so attempts are numbered in the order
   *    the server first receives them (`at`).
   * 3. The attempt is appended with its attempt id as its row id; an id
   *    already kept (a save sent again after it was kept) inserts nothing.
   * 4. Only a newly kept attempt becomes the latest result: a resent one never
   *    replaces a newer answer, nor moves its time.
   *
   * The learner is the signed-in one (`own`; a session is only ever an
   * active account), and the exercise a published one the service graded.
   */
  async saveAttempt(learnerId: LearnerId, attempt: ExerciseAttempt, at: Date): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    const drizzle = (payload.db as unknown as { drizzle: TransactionalDrizzle }).drizzle
    const outcome = outcomeOf(attempt, at)
    const learner = Number(learnerId)
    const exercise = Number(attempt.exerciseId)

    await drizzle.transaction(async (tx) => {
      await tx.execute(sql`
        INSERT INTO "exercise_results"
          ("learner_id", "exercise_id", "grading", "answered_at", "correct", "items_right", "items_total")
        VALUES (${learner}, ${exercise}, ${attempt.grading}::"enum_exercise_results_grading",
          ${outcome.answeredAt}, ${outcome.correct}, ${outcome.itemsRight}, ${outcome.itemsTotal})
        ON CONFLICT ("learner_id", "exercise_id") DO NOTHING
      `)
      const { rows } = await tx.execute(sql`
        SELECT "id" FROM "exercise_results"
        WHERE "learner_id" = ${learner} AND "exercise_id" = ${exercise}
        FOR UPDATE
      `)
      const resultId = Number((rows?.[0] as { id: number | string } | undefined)?.id)
      if (!Number.isInteger(resultId)) throw new Error('The exercise result was not stored')

      const appended = await tx.execute(sql`
        INSERT INTO "exercise_results_attempts"
          ("_order", "_parent_id", "id", "answered_at", "correct", "items_right", "items_total")
        SELECT COALESCE(MAX("_order"), 0) + 1, ${resultId}, ${attempt.attemptId},
          ${outcome.answeredAt}, ${outcome.correct}, ${outcome.itemsRight}, ${outcome.itemsTotal}
        FROM "exercise_results_attempts" WHERE "_parent_id" = ${resultId}
        ON CONFLICT ("id") DO NOTHING
        RETURNING "id"
      `)
      if ((appended.rows ?? []).length === 0) return

      await tx.execute(sql`
        UPDATE "exercise_results" SET
          "grading" = ${attempt.grading}::"enum_exercise_results_grading",
          "answered_at" = ${outcome.answeredAt},
          "correct" = ${outcome.correct},
          "items_right" = ${outcome.itemsRight},
          "items_total" = ${outcome.itemsTotal},
          "updated_at" = now()
        WHERE "id" = ${resultId}
      `)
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
    // Learners cannot write done marks through the API: the server writes for the learner `own` checked.
    if (existing) {
      await payload.update({ collection: 'grammar-done-marks', data: { done }, id: existing.id, overrideAccess: true })
    } else if (done) {
      await payload.create({
        collection: 'grammar-done-marks',
        data: { done, learner: Number(learnerId), topic: Number(topicId) } as never,
        overrideAccess: true,
      })
    }
  }
}
