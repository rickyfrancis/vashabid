import 'server-only'

import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { ActingLearner } from '@/features/learning/repository'
import { databaseOf } from '@/lib/ai/spending'
import type { GradingFailure, SubmissionState } from '../states'
import { MAX_PHOTOS } from './photo'

/** A letter written by hand, as it is stored, with its photos in their order. */
export interface StoredHandwriting {
  failure: GradingFailure | null
  /** What was read went into the letter. */
  filledIn: boolean
  id: number
  letter: number
  photos: StoredPhoto[]
  photosGoneAt: Date | null
  state: SubmissionState
  verdict: unknown
}

export interface StoredPhoto {
  id: number
  sentAt: Date
}

/**
 * The handwritten letters and their photos of one signed-in learner. Every statement names the learner, and photos change
 * only while their letter is a draft that is not being read: two taps, two windows or the reading never undo each other.
 */
export class HandwritingRepository {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload: () => Promise<Payload>,
  ) {}

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get me(): number {
    return Number(this.learner.id)
  }

  /** The letter, a first version being written, is written by hand from now on. */
  async start(letter: number): Promise<void> {
    await this.run(sql`
      INSERT INTO "exam_handwritings" ("learner_id", "letter_id", "task_id", "state", "filled_in", "updated_at", "created_at")
      SELECT "learner_id", "id", "task_id", 'draft', false, now(), now() FROM "exam_submissions"
      WHERE "learner_id" = ${this.me} AND "id" = ${letter} AND "state" = 'draft' AND "version" = 1
      ON CONFLICT ("letter_id") DO NOTHING
    `)
  }

  /** Those of these letters that are written by hand, by letter. */
  async find(letters: number[]): Promise<Map<number, StoredHandwriting>> {
    if (letters.length === 0) return new Map()
    const rows = await this.run(sql`
      SELECT "h"."id", "h"."letter_id", "h"."state", "h"."verdict", "h"."failure", "h"."filled_in", "h"."photos_gone_at",
        COALESCE(json_agg(json_build_object('id', "p"."id", 'sentAt', "p"."sent_at") ORDER BY "p"."index") FILTER (WHERE "p"."id" IS NOT NULL), '[]') AS "photos"
      FROM "exam_handwritings" "h" LEFT JOIN "exam_letter_photos" "p" ON "p"."handwriting_id" = "h"."id"
      WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ANY(${sql.param(letters)}::int[])
      GROUP BY "h"."id"
    `)
    return new Map(
      rows.map((row) => [
        Number(row.letter_id),
        {
          failure: (row.failure as GradingFailure | null) ?? null,
          filledIn: Boolean(row.filled_in),
          id: Number(row.id),
          letter: Number(row.letter_id),
          photos: (row.photos as { id: number; sentAt: string }[]).map(({ id, sentAt }) => ({ id: Number(id), sentAt: new Date(sentAt) })),
          photosGoneAt: row.photos_gone_at ? new Date(row.photos_gone_at as string) : null,
          state: row.state as SubmissionState,
          verdict: row.verdict ?? null,
        },
      ]),
    )
  }

  /** The photo sent under this take for the letter, if it was kept: its answer got lost on the way. */
  async sentBefore(letter: number, take: string): Promise<null | number> {
    const [row] = await this.run(sql`
      SELECT "p"."id" FROM "exam_letter_photos" "p" JOIN "exam_handwritings" "h" ON "h"."id" = "p"."handwriting_id"
      WHERE "p"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter} AND "p"."take" = ${take}
    `)
    return row ? Number(row.id) : null
  }

  /**
   * Keeps a photo after the others, while the letter is a draft whose photos may change and has fewer than `MAX_PHOTOS`.
   * `full` or `closed` when not; then the file is the caller's to remove.
   */
  async addPhoto({ bytes, file, letter, take }: { bytes: number; file: string; letter: number; take: string }): Promise<'closed' | 'full' | number> {
    const [row] = await this.run(sql`
      INSERT INTO "exam_letter_photos" ("learner_id", "handwriting_id", "index", "bytes", "sent_at", "file", "take", "updated_at", "created_at")
      SELECT "h"."learner_id", "h"."id", COALESCE(MAX("p"."index"), -1) + 1, ${bytes}::numeric, now(), ${file}::text, ${take}::text, now(), now()
      FROM "exam_handwritings" "h"
      JOIN "exam_submissions" "s" ON "s"."id" = "h"."letter_id" AND "s"."state" = 'draft'
      LEFT JOIN "exam_letter_photos" "p" ON "p"."handwriting_id" = "h"."id"
      WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter} AND "h"."state" IN ('draft', 'failed')
      GROUP BY "h"."id", "h"."learner_id"
      HAVING COUNT("p"."id") < ${MAX_PHOTOS}
      ON CONFLICT DO NOTHING
      RETURNING "id"
    `)
    if (row) return Number(row.id)
    const found = (await this.find([letter])).get(letter)
    const isOpen = found && (found.state === 'draft' || found.state === 'failed')
    return isOpen && found.photos.length >= MAX_PHOTOS ? 'full' : 'closed'
  }

  /** Removes a photo while its photos may change; answers its file, or null. */
  async removePhoto(id: number): Promise<null | string> {
    const [row] = await this.run(sql`
      DELETE FROM "exam_letter_photos" "p" USING "exam_handwritings" "h", "exam_submissions" "s"
      WHERE "p"."learner_id" = ${this.me} AND "p"."id" = ${id} AND "h"."id" = "p"."handwriting_id" AND "s"."id" = "h"."letter_id"
        AND "s"."state" = 'draft' AND "h"."state" IN ('draft', 'failed')
      RETURNING "p"."file"
    `)
    return row ? String(row.file) : null
  }

  async photo(id: number): Promise<null | { file: string; sentAt: Date }> {
    const [row] = await this.run(sql`SELECT "file", "sent_at" FROM "exam_letter_photos" WHERE "learner_id" = ${this.me} AND "id" = ${id}`)
    return row ? { file: String(row.file), sentAt: new Date(row.sent_at as string) } : null
  }

  /**
   * Sends the photos of a letter being written to be read, or keeps the reason why that can't be: from `draft`, or from
   * `failed`, as only the learner asks again. Not without photos. Answers whether it waits now.
   */
  async toRead(letter: number, failure: GradingFailure | null): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_handwritings" "h" SET "state" = ${failure ? 'failed' : 'waiting'}, "failure" = ${failure}, "lease" = NULL, "updated_at" = now()
      FROM "exam_submissions" "s"
      WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter} AND "s"."id" = "h"."letter_id" AND "s"."state" = 'draft'
        AND "h"."state" IN ('draft', 'failed') AND EXISTS (SELECT 1 FROM "exam_letter_photos" "p" WHERE "p"."handwriting_id" = "h"."id")
      RETURNING "h"."id"
    `)
    return rows.length > 0 && failure === null
  }

  /** Deletes the photos of a letter, which is handed in; answers their files. */
  async dropPhotos(letter: number): Promise<string[]> {
    const rows = await this.run(sql`
      WITH "handwriting" AS (
        UPDATE "exam_handwritings" SET "photos_gone_at" = COALESCE("photos_gone_at", now()), "updated_at" = now()
        WHERE "learner_id" = ${this.me} AND "letter_id" = ${letter} RETURNING "id"
      )
      DELETE FROM "exam_letter_photos" WHERE "handwriting_id" IN (SELECT "id" FROM "handwriting") RETURNING "file"
    `)
    return rows.map(({ file }) => String(file))
  }
}
