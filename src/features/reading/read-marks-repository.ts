import { sql } from '@payloadcms/db-postgres/drizzle'

import { getPayloadClient } from '@/lib/payload/getPayload'
import type { Reader, ReadMarksPort } from './read-marks'

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rowCount?: null | number; rows?: unknown[] }>
}

const idOf = (value: number | { id: number }) => (typeof value === 'object' ? value.id : value)

/**
 * The read marks in Payload, for one signed-in learner. Reads go through
 * the Local API under the learner's own access; learners cannot write marks
 * through the API, so the server writes them for the learner `own` checked.
 */
export class PayloadReadMarks implements ReadMarksPort {
  constructor(
    private readonly reader: Reader,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: number | string): void {
    if (String(learnerId) !== String(this.reader.id)) {
      throw new Error("Refusing to touch another learner's read marks")
    }
  }

  async findRead(learnerId: number | string, sentenceIds: readonly number[]): Promise<number[]> {
    this.own(learnerId)
    if (sentenceIds.length === 0) return []

    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'read-marks',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { sentence: true },
      user: this.reader as never,
      where: { and: [{ learner: { equals: learnerId } }, { sentence: { in: [...sentenceIds] } }] },
    })
    return (docs as { sentence: number | { id: number } }[]).map((document) => idOf(document.sentence))
  }

  /**
   * One `INSERT … ON CONFLICT DO NOTHING`: two clicks at once (or a form sent
   * twice) meet the unique index on learner and sentence, and one row stays.
   */
  async markRead(learnerId: number | string, sentenceId: number): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    const db = (payload.db as unknown as { drizzle: DrizzleExecutor }).drizzle
    await db.execute(sql`
      INSERT INTO "read_marks" ("learner_id", "sentence_id", "updated_at", "created_at")
      VALUES (${Number(learnerId)}, ${sentenceId}, now(), now())
      ON CONFLICT ("learner_id", "sentence_id") DO NOTHING
    `)
  }

  async markUnread(learnerId: number | string, sentenceId: number): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    await payload.delete({
      collection: 'read-marks',
      overrideAccess: true,
      where: { and: [{ learner: { equals: learnerId } }, { sentence: { equals: sentenceId } }] },
    })
  }
}
