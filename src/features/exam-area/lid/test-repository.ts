import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, storedDay } from '../days'
import type { Rehearsal } from '../rehearsal'
import type { LidAnswer } from '@/features/exam/lid'
import { atHandIn, isOver, withChanges, type AnsweredAt, type Changes, type GivenAnswers, type KeptAnswers } from '../item-tasks/rules'

/** The right answers when the test was handed in, by place: the score and the result list both go by them. */
export type TestKeys = Record<string, LidAnswer | null>

/** A test "Leben in Deutschland" (#152) as it is kept: an exam attempt of the kind `lid`. */
export interface StoredLidTest extends KeptAnswers {
  /** The questions asked, by id, in the order of the test. */
  asked: number[]
  deadline: Date
  finishedAt: Date | null
  id: number
  results: TestKeys | null
  startedAt: Date
}

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/** An error of drizzle or Postgres holds what was to be written: answers. Only its kind leaves this file. */
async function withoutAnswers<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    const kind = kindOf(error)
    throw Object.assign(new Error(`A test "Leben in Deutschland" could not be read or written (${kind}).`), { name: kind })
  }
}

const dateOf = (value: unknown) => (value ? new Date(value as string) : null)

const stored = (row: Record<string, unknown>): StoredLidTest => ({
  answeredAt: (row.answered_at ?? {}) as AnsweredAt,
  answers: (row.answers ?? {}) as GivenAnswers,
  asked: (row.asked ?? []) as number[],
  deadline: dateOf(row.deadline)!,
  finishedAt: dateOf(row.finished_at),
  id: Number(row.id),
  results: (row.results ?? null) as TestKeys | null,
  startedAt: dateOf(row.started_at)!,
})

/**
 * The tests of one signed-in learner. Every statement names the learner. A learner has one open test at a time; answers
 * are written with the row locked, so none slips in after the deadline or the end, and of two at once the one given last
 * stays.
 */
export class PayloadLidTests {
  private readonly learnerId: number

  constructor(
    learner: { id: number | string },
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'lid',
  ) {
    this.learnerId = Number(learner.id)
  }

  private async drizzle() {
    return ((await this.payload()).db as unknown as { drizzle: DrizzleExecutor & { transaction<T>(work: (tx: DrizzleExecutor) => Promise<T>): Promise<T> } }).drizzle
  }

  private async select(where: ReturnType<typeof sql>, tail = sql``): Promise<StoredLidTest[]> {
    const { rows } = await withoutAnswers(
      (await this.drizzle()).execute(sql`
        SELECT "id", "asked", "answers", "answered_at", "results", "started_at", "deadline", "finished_at" FROM "exam_attempts"
        WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'lid' AND ${where} ${tail}
      `),
    )
    return rows.map(stored)
  }

  async find(id: number): Promise<null | StoredLidTest> {
    return (await this.select(sql`"id" = ${id}`))[0] ?? null
  }

  async findOpen(): Promise<null | StoredLidTest> {
    return (await this.select(sql`"finished_at" IS NULL`, sql`ORDER BY "id" DESC LIMIT 1`))[0] ?? null
  }

  async findFinished(limit: number): Promise<StoredLidTest[]> {
    return this.select(sql`"finished_at" IS NOT NULL`, sql`ORDER BY "finished_at" DESC, "id" DESC LIMIT ${limit}`)
  }

  /** Begins a test unless one is open: then that one goes on. Of two requests at once one begins. */
  async begin({ asked, deadline, now }: { asked: readonly number[]; deadline: Date; now: Date }): Promise<number> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('lid-test'), ${this.learnerId})`)
        const { rows } = await tx.execute(sql`
          SELECT "id" FROM "exam_attempts" WHERE "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'lid' AND "finished_at" IS NULL ORDER BY "id" DESC LIMIT 1
        `)
        if (rows[0]) return Number(rows[0].id)
        const { rows: made } = await tx.execute(sql`
          INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "asked", "answers", "answered_at", "day", "started_at", "deadline", "updated_at", "created_at")
          VALUES (${this.learnerId}, ${this.exam}, 'lid', ${JSON.stringify(asked)}::jsonb, '{}'::jsonb, '{}'::jsonb, ${storedDay(siteDay(now))}::timestamptz,
            ${now.toISOString()}::timestamptz, ${deadline.toISOString()}::timestamptz, now(), now())
          RETURNING "id"
        `)
        return Number(made[0].id)
      }),
    )
  }

  /** Does something with an open test while nobody else can write it; null when it is finished or not there. */
  private async whileLocked<T>(id: number, work: (tx: DrizzleExecutor, kept: KeptAnswers, deadline: Date) => Promise<T>): Promise<null | T> {
    const drizzle = await this.drizzle()
    return withoutAnswers(
      drizzle.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          SELECT "answers", "answered_at", "deadline" FROM "exam_attempts"
          WHERE "id" = ${id} AND "learner_id" = ${this.learnerId} AND "exam" = ${this.exam} AND "kind" = 'lid' AND "finished_at" IS NULL FOR UPDATE
        `)
        if (!rows[0]) return null
        const { answered_at: answeredAt, answers, deadline } = rows[0]
        return work(tx, { answeredAt: (answeredAt ?? {}) as AnsweredAt, answers: (answers ?? {}) as GivenAnswers }, dateOf(deadline)!)
      }),
    )
  }

  /** Keeps changes to an open test, and says what there is now; null when it is finished, over or not there. */
  save(id: number, changes: Changes, now: Date): Promise<(KeptAnswers & { deadline: Date }) | null> {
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

  /** Whether one of the learner's tests asked this question. */
  async hasAsked(question: number): Promise<boolean> {
    return (await this.select(sql`"asked" @> ${JSON.stringify([question])}::jsonb`, sql`LIMIT 1`)).length > 0
  }

  /** Ends an open test and keeps its right answers, with the last changes if they are in time; false when there was none. */
  async finish(id: number, changes: Changes, keys: TestKeys, now: Date): Promise<boolean> {
    const done = await this.whileLocked(id, async (tx, before, deadline) => {
      const { answeredAt, answers, end } = atHandIn(before, deadline, changes, now)
      await tx.execute(sql`
        UPDATE "exam_attempts" SET "answers" = ${JSON.stringify(answers)}::jsonb, "answered_at" = ${JSON.stringify(answeredAt)}::jsonb,
          "results" = ${JSON.stringify(keys)}::jsonb, "finished_at" = ${end.toISOString()}::timestamptz, "updated_at" = now()
        WHERE "id" = ${id}
      `)
      return true
    })
    return done === true
  }
}

/** The tests as they will be once handed in: `finish` writes into the rehearsal, not the database (#221). */
export class RehearsedLidTests extends PayloadLidTests {
  constructor(
    private readonly rehearsal: Rehearsal,
    learner: { id: number | string },
    payload?: () => Promise<Payload>,
  ) {
    super(learner, payload)
  }

  private asRehearsed = (test: StoredLidTest): StoredLidTest => ({ ...test, ...this.rehearsal.lidTests.get(test.id) })

  override async find(id: number): Promise<null | StoredLidTest> {
    const found = await super.find(id)
    return found && this.asRehearsed(found)
  }

  override async findOpen(): Promise<null | StoredLidTest> {
    const found = await super.findOpen()
    const test = found && this.asRehearsed(found)
    return test && !test.finishedAt ? test : null
  }

  override async findFinished(limit: number): Promise<StoredLidTest[]> {
    const stored = await super.findFinished(limit)
    // One handed in since it was rehearsed is in both.
    const listed = new Set(stored.map(({ id }) => id))
    const ended = await Promise.all([...this.rehearsal.lidTests.keys()].filter((id) => !listed.has(id)).map((id) => this.find(id)))
    return [...stored, ...ended.flatMap((test) => test ?? [])]
      .sort((a, b) => b.finishedAt!.getTime() - a.finishedAt!.getTime() || b.id - a.id)
      .slice(0, limit)
  }

  override async finish(id: number, changes: Changes, keys: TestKeys, now: Date): Promise<boolean> {
    const before = await this.find(id)
    if (!before || before.finishedAt) return false
    const { answeredAt, answers, end } = atHandIn(before, before.deadline, changes, now)
    this.rehearsal.lidTests.set(id, { answeredAt, answers, finishedAt: end, results: keys })
    return true
  }
}
