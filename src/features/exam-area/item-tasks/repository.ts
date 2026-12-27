import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { ExamAttempt } from '@payload-types'
import type { Payload, Where } from 'payload'

import { practicePool, type ExamPart } from '@/features/exam/parts'
import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, storedDay } from '../days'
import type { Rehearsal } from '../rehearsal'
import { atHandIn, isOver, withChanges, type AnsweredAt, type AttemptMode, type Changes, type GivenAnswers, type ItemResults, type KeptAnswers } from './rules'
import type { ListedItemTask } from './types'

/** Which tasks there are to practise: published, not retired, and not in a practice exam. */
export class ItemTaskRepository {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  /** The published and not retired grammar topics with these Wörter ids (#147), for the links of checked items. */
  async findGrammarTopics(keys: readonly string[]): Promise<Map<string, { name: string; slug: string }>> {
    if (keys.length === 0) return new Map()
    const { docs } = await (await this.payload()).find({
      collection: 'grammar-topics',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { importKey: true, name: true, slug: true },
      where: { and: [{ importKey: { in: [...keys] } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return new Map(docs.flatMap(({ importKey, name, slug }) => (importKey ? [[importKey, { name, slug }]] : [])))
  }

  /** `size`: how many items a task has. */
  async findAll(parts: readonly ExamPart[]): Promise<(ListedItemTask & { size: number })[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { items: { type: true }, part: true, topic: true },
      sort: 'id',
      where: {
        and: [
          { exam: { equals: this.exam } },
          { part: { in: [...parts] } },
          { pool: { equals: practicePool } },
          { _status: { equals: 'published' } },
          { lifecycleStatus: { equals: 'active' } },
        ],
      },
    })
    return docs.map(({ id, items, part, topic }) => ({ id, part, size: items?.length ?? 0, topic }))
  }
}

export interface StoredItemAttempt extends KeptAnswers {
  asked: number[]
  deadline: Date | null
  finishedAt: Date | null
  id: number
  mode: AttemptMode
  /** 1: the learner had never seen the task. */
  number: number
  part: ExamPart
  /** Hören: when the recording began to play. */
  playedAt: Date | null
  results: ItemResults | null
  startedAt: Date
  /** Null once the task is deleted. */
  task: null | number
}

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * An error of drizzle or Postgres holds what was to be written: answers and results. Pages write too, when the time is
 * over, and Next.js logs an error of a page whole. So only its kind leaves this file, as the
 * name of a new one, where `kindOf` finds it.
 */
async function withoutAnswers<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    const kind = kindOf(error)
    throw Object.assign(new Error(`An attempt at an exam task could not be read or written (${kind}).`), { name: kind })
  }
}

const dateOf = (value: unknown) => (value ? new Date(value as string) : null)

/**
 * The attempts of one signed-in learner at tasks with exam items. Every statement names the learner. Answers are written
 * with the row locked, so none slips in after the deadline or the end, and of two at once the one given last stays.
 */
export class PayloadItemAttempts {
  private readonly learnerId: number

  constructor(
    learner: ActingLearner,
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {
    this.learnerId = Number(learner.id)
  }

  private async drizzle() {
    return ((await this.payload()).db as unknown as { drizzle: DrizzleExecutor & { transaction<T>(work: (tx: DrizzleExecutor) => Promise<T>): Promise<T> } }).drizzle
  }

  private async execute(query: unknown) {
    return withoutAnswers((await this.drizzle()).execute(query))
  }

  private async findWhere(where: Where): Promise<StoredItemAttempt[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-attempts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      sort: 'id',
      where: { and: [{ exam: { equals: this.exam } }, { learner: { equals: this.learnerId } }, { kind: { equals: 'items' } }, where] },
    })
    return (docs as ExamAttempt[]).flatMap((doc) =>
      doc.part && doc.startedAt
        ? [
            {
              answeredAt: (doc.answeredAt ?? {}) as AnsweredAt,
              answers: (doc.answers ?? {}) as GivenAnswers,
              asked: (doc.asked ?? []) as number[],
              deadline: dateOf(doc.deadline),
              finishedAt: dateOf(doc.finishedAt),
              id: doc.id,
              mode: doc.mode ?? 'practice',
              number: doc.attemptNumber ?? 1,
              part: doc.part,
              playedAt: dateOf(doc.playedAt),
              results: (doc.results ?? null) as ItemResults | null,
              startedAt: new Date(doc.startedAt),
              task: typeof doc.task === 'number' ? doc.task : null,
            },
          ]
        : [],
    )
  }

  findAll(): Promise<StoredItemAttempt[]> {
    return this.findWhere({})
  }

  async find(id: number): Promise<null | StoredItemAttempt> {
    return (await this.findWhere({ id: { equals: id } }))[0] ?? null
  }

  /**
   * Begins an attempt, unless one at this task is open: then that one goes on. Of two requests at once one begins. Open
   * practice without an answer begins anew, in whatever way is chosen now.
   */
  async begin({ asked, deadline, mode, now, part, task }: {
    asked: readonly number[]
    deadline: Date | null
    mode: AttemptMode
    now: Date
    part: ExamPart
    task: number
  }): Promise<null | number> {
    await this.execute(sql`
      UPDATE "exam_attempts" SET "mode" = ${mode}, "asked" = ${JSON.stringify(asked)}::jsonb, "day" = ${storedDay(siteDay(now))}::timestamptz,
        "started_at" = ${now.toISOString()}::timestamptz, "deadline" = ${deadline?.toISOString() ?? null}::timestamptz, "updated_at" = now()
      WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'items' AND "task_id" = ${task} AND "finished_at" IS NULL
        AND "mode" = 'practice' AND "answers" = '{}'::jsonb
    `)
    await this.execute(sql`
      INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "task_id", "part", "mode", "attempt_number", "asked", "answers", "day", "started_at", "deadline", "updated_at", "created_at")
      SELECT ${this.learnerId}, ${this.exam}, 'items', ${task}, ${part}, ${mode}, coalesce(max("attempt_number"), 0) + 1, ${JSON.stringify(asked)}::jsonb, '{}'::jsonb,
        ${storedDay(siteDay(now))}::timestamptz, ${now.toISOString()}::timestamptz, ${deadline?.toISOString() ?? null}::timestamptz, now(), now()
      FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'items' AND "task_id" = ${task}
      HAVING count(*) FILTER (WHERE "finished_at" IS NULL) = 0
      ON CONFLICT DO NOTHING
    `)
    const [open] = await this.findWhere({ and: [{ task: { equals: task } }, { finishedAt: { exists: false } }] })
    return open?.id ?? null
  }

  /** Does something with an open attempt while nobody else can write it; null when it is finished or not there. */
  private async whileLocked<T>(id: number, work: (tx: DrizzleExecutor, kept: KeptAnswers, deadline: Date | null) => Promise<T>): Promise<null | T> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          SELECT "answers", "answered_at", "deadline" FROM "exam_attempts"
          WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'items' AND "finished_at" IS NULL FOR UPDATE
        `)
        if (!rows[0]) return null
        const { answered_at: answeredAt, answers, deadline } = rows[0]
        return work(tx, { answeredAt: (answeredAt ?? {}) as AnsweredAt, answers: (answers ?? {}) as GivenAnswers }, dateOf(deadline))
      }),
    )
  }

  /** Keeps changes to an open attempt, and says what there is now; null when it is finished, over or not there. */
  save(id: number, changes: Changes, now: Date): Promise<(KeptAnswers & { deadline: Date | null }) | null> {
    return this.whileLocked(id, async (tx, before, deadline) => {
      if (isOver(deadline, now)) return null
      const kept = withChanges(before, changes)
      if (Object.keys(changes).length > 0) {
        await tx.execute(sql`
          UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(kept.answers)}::jsonb, "answered_at" = ${JSON.stringify(kept.answeredAt)}::jsonb, "updated_at" = now()
          WHERE "id" = ${id}
        `)
      }
      return { ...kept, deadline }
    })
  }

  /** Hören: the recording of an open attempt has begun to play, if it had not before. */
  async markPlayed(id: number, now: Date): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_attempts" SET "played_at" = ${now.toISOString()}::timestamptz, "updated_at" = now()
      WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'items' AND "finished_at" IS NULL AND "played_at" IS NULL
    `)
  }

  /** Ends an open attempt and keeps what is right, with the last changes if they are in time. */
  async finish(id: number, changes: Changes, grade: (answers: GivenAnswers) => ItemResults, now: Date): Promise<void> {
    await this.whileLocked(id, async (tx, before, deadline) => {
      const { answeredAt, answers, end } = atHandIn(before, deadline, changes, now)
      await tx.execute(sql`
        UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(answers)}::jsonb, "answered_at" = ${JSON.stringify(answeredAt)}::jsonb,
          "results" = ${JSON.stringify(grade(answers))}::jsonb, "finished_at" = ${end.toISOString()}::timestamptz, "updated_at" = now()
        WHERE "id" = ${id}
      `)
    })
  }
}

/** The attempts as they will be once handed in: `finish` writes into the rehearsal, not the database (#221). */
export class RehearsedItemAttempts extends PayloadItemAttempts {
  constructor(
    private readonly rehearsal: Rehearsal,
    learner: ActingLearner,
    payload?: () => Promise<Payload>,
  ) {
    super(learner, payload)
  }

  private asRehearsed = (attempt: StoredItemAttempt): StoredItemAttempt => ({ ...attempt, ...this.rehearsal.items.get(attempt.id) })

  override async findAll(): Promise<StoredItemAttempt[]> {
    return (await super.findAll()).map(this.asRehearsed)
  }

  override async find(id: number): Promise<null | StoredItemAttempt> {
    const found = await super.find(id)
    return found && this.asRehearsed(found)
  }

  override async finish(id: number, changes: Changes, grade: (answers: GivenAnswers) => ItemResults, now: Date): Promise<void> {
    const before = await this.find(id)
    if (!before || before.finishedAt) return
    const { answeredAt, answers, end } = atHandIn(before, before.deadline, changes, now)
    this.rehearsal.items.set(id, { answeredAt, answers, finishedAt: end, results: grade(answers) })
  }
}
