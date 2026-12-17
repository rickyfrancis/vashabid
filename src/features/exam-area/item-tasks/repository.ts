import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { ExamAttempt } from '@payload-types'
import type { Where } from 'payload'

import { practicePool, type ExamPart } from '@/features/exam/parts'
import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, storedDay } from '../days'
import { earliestOpenDeadline, isOver, type AttemptMode, type GivenAnswers, type ItemResults } from './rules'
import type { ListedItemTask } from './types'

/** Which tasks there are to practise: published, not retired, and not in a practice exam. */
export class ItemTaskRepository {
  constructor(private readonly payload = getPayloadClient) {}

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

export interface StoredItemAttempt {
  answers: GivenAnswers
  asked: number[]
  deadline: Date | null
  finishedAt: Date | null
  id: number
  mode: AttemptMode
  /** 1: the learner had never seen the task. */
  number: number
  part: ExamPart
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
 * over, and Next.js logs an error of a page whole. So only its kind leaves this file.
 */
async function withoutAnswers<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    throw new Error(`An attempt at an exam task could not be read or written (${kindOf(error)}).`)
  }
}

const dateOf = (value: unknown) => (value ? new Date(value as string) : null)

/**
 * The attempts of one signed-in learner at tasks with exam items. Every statement names the learner. The deadline and the
 * end are checked in the statement that writes, so no answer slips in after them.
 */
export class PayloadItemAttempts {
  private readonly learnerId: number

  constructor(
    learner: ActingLearner,
    private readonly payload = getPayloadClient,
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
      where: { and: [{ learner: { equals: this.learnerId } }, { kind: { equals: 'items' } }, where] },
    })
    return (docs as ExamAttempt[]).flatMap((doc) =>
      doc.part && doc.startedAt
        ? [
            {
              answers: (doc.answers ?? {}) as GivenAnswers,
              asked: (doc.asked ?? []) as number[],
              deadline: dateOf(doc.deadline),
              finishedAt: dateOf(doc.finishedAt),
              id: doc.id,
              mode: doc.mode ?? 'practice',
              number: doc.attemptNumber ?? 1,
              part: doc.part,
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
      WHERE "learner_id" = ${this.learnerId} AND "kind" = 'items' AND "task_id" = ${task} AND "finished_at" IS NULL
        AND "mode" = 'practice' AND "answers" = '{}'::jsonb
    `)
    await this.execute(sql`
      INSERT INTO "exam_attempts" ("learner_id", "kind", "task_id", "part", "mode", "attempt_number", "asked", "answers", "day", "started_at", "deadline", "updated_at", "created_at")
      SELECT ${this.learnerId}, 'items', ${task}, ${part}, ${mode}, coalesce(max("attempt_number"), 0) + 1, ${JSON.stringify(asked)}::jsonb, '{}'::jsonb,
        ${storedDay(siteDay(now))}::timestamptz, ${now.toISOString()}::timestamptz, ${deadline?.toISOString() ?? null}::timestamptz, now(), now()
      FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "kind" = 'items' AND "task_id" = ${task}
      HAVING count(*) FILTER (WHERE "finished_at" IS NULL) = 0
      ON CONFLICT DO NOTHING
    `)
    const [open] = await this.findWhere({ and: [{ task: { equals: task } }, { finishedAt: { exists: false } }] })
    return open?.id ?? null
  }

  /** Adds answers to an open attempt in one statement; null when it is finished, over or not there. */
  async save(id: number, changes: GivenAnswers, now: Date): Promise<null | { answers: GivenAnswers; deadline: Date | null }> {
    const { rows } = await this.execute(sql`
      UPDATE "exam_attempts" SET "answers" = coalesce("answers", '{}'::jsonb) || ${JSON.stringify(changes)}::jsonb, "updated_at" = now()
      WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "kind" = 'items' AND "finished_at" IS NULL
        AND ("deadline" IS NULL OR "deadline" >= ${earliestOpenDeadline(now).toISOString()}::timestamptz)
      RETURNING "answers", "deadline"
    `)
    const row = rows[0]
    return row ? { answers: row.answers as GivenAnswers, deadline: dateOf(row.deadline) } : null
  }

  /**
   * Ends an open attempt and keeps what is right, with the last answers if they are in time. The row is locked
   * meanwhile, so an answer from another window is either in the result or refused.
   */
  async finish(id: number, changes: GivenAnswers, grade: (answers: GivenAnswers) => ItemResults, now: Date): Promise<void> {
    const drizzle = await this.drizzle()
    await withoutAnswers(drizzle.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`
        SELECT "answers", "deadline" FROM "exam_attempts"
        WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "kind" = 'items' AND "finished_at" IS NULL FOR UPDATE
      `)
      if (!rows[0]) return
      const deadline = dateOf(rows[0].deadline)
      const saved = (rows[0].answers ?? {}) as GivenAnswers
      const answers = isOver(deadline, now) ? saved : { ...saved, ...changes }
      const end = deadline !== null && deadline < now ? deadline : now
      await tx.execute(sql`
        UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(answers)}::jsonb, "results" = ${JSON.stringify(grade(answers))}::jsonb,
          "finished_at" = ${end.toISOString()}::timestamptz, "updated_at" = now()
        WHERE "id" = ${id}
      `)
    }))
  }
}
