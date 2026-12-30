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
  typesItself: boolean
  verdict: unknown
}

export interface StoredPhoto {
  id: number
  sentAt: Date
}

/** While the photos of a letter may change: it is not being read. */
const PHOTOS_MAY_CHANGE = sql.raw(`('draft', 'failed', 'done')`)

/**
 * Once the photos change, a reading that was done is to be done again (review 1): it goes back to `draft`, and what it
 * read goes. What it filled into the letter stays there: it is the learner's text now. The choice to type is undone
 * too (fix 2), so the new photos can be read. One UPDATE, as a row may change only once in a statement.
 */
const PHOTOS_CHANGED = sql`
  "state" = CASE WHEN "state" = 'done' THEN 'draft' ELSE "state" END,
  "verdict" = CASE WHEN "state" = 'done' THEN NULL ELSE "verdict" END,
  "filled_in" = CASE WHEN "state" = 'done' THEN false ELSE "filled_in" END,
  "types_itself" = false, "updated_at" = now()`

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

  /** The letter, a first version being written for practice, is written by hand from now on; a mock's never is (#151), nor an answer sheet's (#260). */
  async start(letter: number): Promise<void> {
    await this.run(sql`
      INSERT INTO "exam_handwritings" ("learner_id", "letter_id", "task_id", "state", "filled_in", "updated_at", "created_at")
      SELECT "learner_id", "id", "task_id", 'draft', false, now(), now() FROM "exam_submissions"
      WHERE "learner_id" = ${this.me} AND "id" = ${letter} AND "state" = 'draft' AND "version" = 1 AND "mock_id" IS NULL AND "sheet_id" IS NULL
      ON CONFLICT ("letter_id") DO NOTHING
    `)
  }

  /** Those of these letters that are written by hand, by letter. */
  async find(letters: number[]): Promise<Map<number, StoredHandwriting>> {
    if (letters.length === 0) return new Map()
    const rows = await this.run(sql`
      SELECT "h"."id", "h"."letter_id", "h"."state", "h"."verdict", "h"."failure", "h"."filled_in", "h"."photos_gone_at", "h"."types_itself",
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
          typesItself: Boolean(row.types_itself),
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
      WITH "added" AS (
        INSERT INTO "exam_letter_photos" ("learner_id", "handwriting_id", "index", "bytes", "sent_at", "file", "take", "updated_at", "created_at")
        SELECT "h"."learner_id", "h"."id", COALESCE(MAX("p"."index"), -1) + 1, ${bytes}::numeric, now(), ${file}::text, ${take}::text, now(), now()
        FROM "exam_handwritings" "h"
        JOIN "exam_submissions" "s" ON "s"."id" = "h"."letter_id" AND "s"."state" = 'draft'
        LEFT JOIN "exam_letter_photos" "p" ON "p"."handwriting_id" = "h"."id"
        WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter} AND "h"."state" IN ${PHOTOS_MAY_CHANGE}
        GROUP BY "h"."id", "h"."learner_id"
        HAVING COUNT("p"."id") < ${MAX_PHOTOS}
        ON CONFLICT DO NOTHING
        RETURNING "id", "handwriting_id"
      ), "again" AS (
        UPDATE "exam_handwritings" SET ${PHOTOS_CHANGED} WHERE "id" IN (SELECT "handwriting_id" FROM "added")
      )
      SELECT "id" FROM "added"
    `)
    if (row) return Number(row.id)
    const found = (await this.find([letter])).get(letter)
    const isOpen = found && (found.state === 'draft' || found.state === 'failed' || found.state === 'done')
    return isOpen && found.photos.length >= MAX_PHOTOS ? 'full' : 'closed'
  }

  /** Removes a photo while its photos may change; answers its file, or null. */
  async removePhoto(id: number): Promise<null | string> {
    const [row] = await this.run(sql`
      WITH "removed" AS (
        DELETE FROM "exam_letter_photos" "p" USING "exam_handwritings" "h", "exam_submissions" "s"
        WHERE "p"."learner_id" = ${this.me} AND "p"."id" = ${id} AND "h"."id" = "p"."handwriting_id" AND "s"."id" = "h"."letter_id"
          AND "s"."state" = 'draft' AND "h"."state" IN ${PHOTOS_MAY_CHANGE}
        RETURNING "p"."file", "p"."handwriting_id"
      ), "again" AS (
        UPDATE "exam_handwritings" SET ${PHOTOS_CHANGED} WHERE "id" IN (SELECT "handwriting_id" FROM "removed")
      )
      SELECT "file" FROM "removed"
    `)
    return row ? String(row.file) : null
  }

  /** A photo's file, and when the first photo of its letter was sent: they all go 7 days after that (review 1). */
  async photo(id: number): Promise<null | { file: string; firstSentAt: Date }> {
    const [row] = await this.run(sql`
      SELECT "p"."file", (SELECT MIN("q"."sent_at") FROM "exam_letter_photos" "q" WHERE "q"."handwriting_id" = "p"."handwriting_id") AS "first"
      FROM "exam_letter_photos" "p" WHERE "p"."learner_id" = ${this.me} AND "p"."id" = ${id}
    `)
    return row ? { file: String(row.file), firstSentAt: new Date(row.first as string) } : null
  }

  /** The learner types the letter from their pages, and wants the editor kept (review 1). */
  async typeItself(letter: number): Promise<void> {
    await this.run(sql`
      UPDATE "exam_handwritings" SET "types_itself" = true, "updated_at" = now()
      WHERE "learner_id" = ${this.me} AND "letter_id" = ${letter}
    `)
  }

  /**
   * Sends the photos of a letter being written to be read, or keeps the reason why that can't be: from `draft`, or from
   * `failed`, as only the learner asks again. Not without photos. Asking undoes the choice to type (fix 2). Answers
   * whether it waits now.
   */
  async toRead(letter: number, failure: GradingFailure | null): Promise<boolean> {
    const rows = await this.run(sql`
      UPDATE "exam_handwritings" "h" SET "state" = ${failure ? 'failed' : 'waiting'}, "failure" = ${failure}, "lease" = NULL, "types_itself" = false, "updated_at" = now()
      FROM "exam_submissions" "s"
      WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter} AND "s"."id" = "h"."letter_id" AND "s"."state" = 'draft'
        AND "h"."state" IN ('draft', 'failed') AND EXISTS (SELECT 1 FROM "exam_letter_photos" "p" WHERE "p"."handwriting_id" = "h"."id")
      RETURNING "h"."id"
    `)
    return rows.length > 0 && failure === null
  }

  /**
   * Deletes the photos of a letter if the first was sent before `before`, as the clean-up does for all (fix 2); answers
   * their files.
   */
  async dropExpired(letter: number, before: Date): Promise<string[]> {
    const rows = await this.run(sql`
      WITH "handwriting" AS (
        SELECT "h"."id" FROM "exam_handwritings" "h" JOIN "exam_letter_photos" "p" ON "p"."handwriting_id" = "h"."id"
        WHERE "h"."learner_id" = ${this.me} AND "h"."letter_id" = ${letter}
        GROUP BY "h"."id" HAVING MIN("p"."sent_at") < ${before.toISOString()}::timestamptz
      ), "gone" AS (
        DELETE FROM "exam_letter_photos" WHERE "handwriting_id" IN (SELECT "id" FROM "handwriting") RETURNING "file"
      ), "marked" AS (
        UPDATE "exam_handwritings" SET "photos_gone_at" = COALESCE("photos_gone_at", now()), "updated_at" = now()
        WHERE "id" IN (SELECT "id" FROM "handwriting")
      )
      SELECT "file" FROM "gone"
    `)
    return rows.map(({ file }) => String(file))
  }

  /**
   * Deletes the photos of a letter, which is handed in; answers their files. A reading that has not begun is called off
   * (review 1); one that runs ends, and fills in nothing, as the letter is no draft any more.
   */
  async dropPhotos(letter: number): Promise<string[]> {
    const rows = await this.run(sql`
      WITH "handwriting" AS (
        UPDATE "exam_handwritings"
        SET "photos_gone_at" = COALESCE("photos_gone_at", now()), "updated_at" = now(),
          "state" = CASE WHEN "state" = 'waiting' THEN 'draft' ELSE "state" END
        WHERE "learner_id" = ${this.me} AND "letter_id" = ${letter} RETURNING "id"
      )
      DELETE FROM "exam_letter_photos" WHERE "handwriting_id" IN (SELECT "id" FROM "handwriting") RETURNING "file"
    `)
    return rows.map(({ file }) => String(file))
  }
}
