import { sql } from '@payloadcms/db-postgres/drizzle'

import { getPayloadClient } from '@/lib/payload/getPayload'
import type { Reader, StudyMarksPort } from './marks'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rowCount?: null | number; rows?: unknown[] }>
}

/**
 * The studied marks in Payload, for one signed-in learner: reads under the learner's own access; the server writes
 * for the learner `own` checked, as learners cannot write marks through the API.
 */
export class PayloadStudyMarks implements StudyMarksPort {
  constructor(
    private readonly reader: Reader,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: number | string): void {
    if (String(learnerId) !== String(this.reader.id)) throw new Error("Refusing to touch another learner's studied marks")
  }

  async studied(learnerId: number | string): Promise<string[]> {
    this.own(learnerId)
    const { docs } = await (await this.payload()).find({
      collection: 'exam-study-marks',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { letterKey: true },
      user: this.reader as never,
      where: { learner: { equals: learnerId } },
    })
    return docs.map(({ letterKey }) => letterKey)
  }

  /** One `INSERT … ON CONFLICT DO NOTHING`: a double tap meets the unique index and one row stays. */
  async mark(learnerId: number | string, key: string): Promise<void> {
    this.own(learnerId)
    const db = ((await this.payload()).db as unknown as { drizzle: DrizzleExecutor }).drizzle
    await db.execute(sql`
      INSERT INTO "exam_study_marks" ("learner_id", "letter_key", "updated_at", "created_at")
      VALUES (${Number(learnerId)}, ${key}, now(), now())
      ON CONFLICT ("learner_id", "letter_key") DO NOTHING
    `)
  }

  async unmark(learnerId: number | string, key: string): Promise<void> {
    this.own(learnerId)
    await (await this.payload()).delete({
      collection: 'exam-study-marks',
      overrideAccess: true,
      where: { and: [{ learner: { equals: learnerId } }, { letterKey: { equals: key } }] },
    })
  }
}
