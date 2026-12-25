import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Where } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { dayOfStored, storedDay, type Day } from './days'
import type { Paper } from './results/paper'
import type { TaskDone } from './speaking/order'

export type StoredPaper = Paper & { id: number }

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/**
 * The attempts of one signed-in learner at one exam (#214). Learners can't write them through the API, so the server does, and every
 * statement here names the learner.
 */
export class PayloadExamAttempts {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  /** This learner's attempts at this exam (#214). */
  private own(kind: string): Where[] {
    return [{ exam: { equals: this.exam } }, { learner: { equals: this.learner.id } }, { kind: { equals: kind } }]
  }

  async findSpeaking(): Promise<TaskDone[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-attempts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { day: true, task: true },
      where: { and: this.own('speaking') },
    })
    return docs.flatMap(({ day, task }) => (typeof task === 'number' ? [{ day: dayOfStored(day), task }] : []))
  }

  /** One statement: of two requests at once, or a task done twice on a day, one row stays. */
  async saveSpeaking(task: number, day: Day): Promise<void> {
    const { drizzle } = (await this.payload()).db as unknown as { drizzle: DrizzleExecutor }
    await drizzle.execute(sql`
      INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "task_id", "day", "attempt_number", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${this.exam}, 'speaking', ${task}, ${storedDay(day)}::timestamptz, 1, now(), now())
      ON CONFLICT ("learner_id", "task_id", "day", "attempt_number") DO NOTHING
    `)
  }
  /** The day the latest mock exam was begun (#151), if any. */
  async latestMockDay(): Promise<Day | null> {
    const { drizzle } = (await this.payload()).db as unknown as { drizzle: DrizzleExecutor }
    const { rows = [] } = await drizzle.execute(sql`SELECT max("day") AS "day" FROM "exam_attempts" WHERE "learner_id" = ${Number(this.learner.id)} AND "exam" = ${this.exam} AND "kind" = 'mock'`)
    const day = (rows[0] as { day: null | string } | undefined)?.day
    return day ? dayOfStored(new Date(day).toISOString()) : null
  }

  private ownPaper(id: number): Where {
    return { and: [{ id: { equals: id } }, ...this.own('paper')] }
  }

  /** The practice exams on paper, the latest first. */
  async findPapers(): Promise<StoredPaper[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-attempts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      sort: ['-day', '-id'],
      where: { and: this.own('paper') },
    })
    return docs.map(({ day, hoerenLesen, id, name, schreiben, sprechen }) => ({
      day: dayOfStored(day),
      id,
      name: name ?? null,
      points: { 'hoeren-lesen': hoerenLesen ?? null, schreiben: schreiben ?? null, sprechen: sprechen ?? null },
    }))
  }

  /** Keeps a new practice exam (no id) or corrects one of the learner's; false when they have no such one. */
  async savePaper(id: null | number, { day, name, points }: Paper): Promise<boolean> {
    const payload = await this.payload()
    const data = { day: storedDay(day), hoerenLesen: points['hoeren-lesen'], name, schreiben: points.schreiben, sprechen: points.sprechen }
    if (id === null) {
      await payload.create({ collection: 'exam-attempts', data: { ...data, exam: this.exam, kind: 'paper', learner: Number(this.learner.id) }, overrideAccess: true })
      return true
    }
    const { docs } = await payload.update({ collection: 'exam-attempts', data, overrideAccess: true, where: this.ownPaper(id) })
    return docs.length > 0
  }

  async deletePaper(id: number): Promise<boolean> {
    const { docs } = await (await this.payload()).delete({ collection: 'exam-attempts', overrideAccess: true, where: this.ownPaper(id) })
    return docs.length > 0
  }
}
