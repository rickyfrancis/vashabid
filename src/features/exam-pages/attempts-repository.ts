import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { dayOfStored, storedDay, type Day } from './days'
import type { SpeakingDone } from './speaking/order'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/**
 * The exam attempts of one signed-in learner. Learners can't write them through the API, so the server does, and every
 * statement here names the learner.
 */
export class PayloadExamAttempts {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  async findSpeaking(): Promise<SpeakingDone[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-attempts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { day: true, task: true },
      where: { and: [{ learner: { equals: this.learner.id } }, { kind: { equals: 'speaking' } }] },
    })
    return docs.flatMap(({ day, task }) => (typeof task === 'number' ? [{ day: dayOfStored(day), task }] : []))
  }

  /** One statement: of two requests at once, or a task done twice on a day, one row stays. */
  async saveSpeaking(task: number, day: Day): Promise<void> {
    const { drizzle } = (await this.payload()).db as unknown as { drizzle: DrizzleExecutor }
    await drizzle.execute(sql`
      INSERT INTO "exam_attempts" ("learner_id", "kind", "task_id", "day", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, 'speaking', ${task}, ${storedDay(day)}::timestamptz, now(), now())
      ON CONFLICT ("learner_id", "task_id", "day") DO NOTHING
    `)
  }
}
