import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { databaseOf } from '@/lib/ai/spending'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { letterPhotoFiles } from './files'
import { PHOTO_MS } from './photo'

const HOUR = 60 * 60 * 1000

/**
 * Deletes the photos of handwritten letters that are due: all of a letter's, 7 days after the first was sent, whatever
 * became of the letter (review 1: pages that went one by one would be read from the middle); and files
 * that no photo has, as one left behind by a failed upload. The server runs it at its start and every hour.
 */
export async function cleanUpLetterPhotos({
  files = letterPhotoFiles(),
  now = () => new Date(),
  payload = getPayloadClient,
}: { files?: VoiceSampleFiles; now?: () => Date; payload?: () => Promise<Payload> } = {}): Promise<void> {
  const database = databaseOf(await payload())
  const time = now().getTime()
  const { rows: due } = await database.execute(sql`
    WITH "gone" AS (
      DELETE FROM "exam_letter_photos" WHERE "handwriting_id" IN (
        SELECT "handwriting_id" FROM "exam_letter_photos" GROUP BY "handwriting_id"
        HAVING MIN("sent_at") < ${new Date(time - PHOTO_MS).toISOString()}::timestamptz
      ) RETURNING "file", "handwriting_id"
    ), "marked" AS (
      UPDATE "exam_handwritings" SET "photos_gone_at" = COALESCE("photos_gone_at", now()), "updated_at" = now()
      WHERE "id" IN (SELECT "handwriting_id" FROM "gone")
    )
    SELECT "file" FROM "gone"
  `)
  // A file that can't be removed now is found below next time: no photo has it any more.
  for (const { file } of due as { file: string }[]) await files.remove(file)

  // The files first: a photo kept in between has its name in the second list. A file an hour old is not one being sent.
  const old = await files.namesBefore(new Date(time - HOUR))
  if (old.length === 0) return
  const { rows } = await database.execute(sql`SELECT "file" FROM "exam_letter_photos"`)
  const known = new Set((rows as { file: string }[]).map(({ file }) => file))
  for (const name of old) if (!known.has(name)) await files.remove(name)
}
