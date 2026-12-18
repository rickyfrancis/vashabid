import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { databaseOf } from '@/lib/ai/spending'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { speakingFiles } from './files'
import { SOUND_MS } from './service'

const HOUR = 60 * 60 * 1000

/**
 * Deletes the sound of speaking practice that is due: what was sent 7 days ago, whatever became of its transcript, which
 * stays; and files that no recording has, as one left behind by a failed upload. The server runs it at its start and
 * every hour, with the voice samples' clean-up.
 */
export async function cleanUpSpeaking({
  files = speakingFiles(),
  now = () => new Date(),
  payload = getPayloadClient,
}: { files?: VoiceSampleFiles; now?: () => Date; payload?: () => Promise<Payload> } = {}): Promise<void> {
  const database = databaseOf(await payload())
  const time = now().getTime()
  const { rows: due } = await database.execute(sql`
    WITH "before" AS (
      SELECT "id", "file" FROM "exam_recordings" WHERE "file" IS NOT NULL AND "sent_at" < ${new Date(time - SOUND_MS).toISOString()}::timestamptz
      FOR UPDATE
    )
    UPDATE "exam_recordings" SET "file" = NULL, "audio_gone_at" = now(), "updated_at" = now()
    FROM "before" WHERE "exam_recordings"."id" = "before"."id" RETURNING "before"."file"
  `)
  // A file that can't be removed now is found below next time: no recording has it any more.
  for (const { file } of due as { file: string }[]) await files.remove(file)

  // The files first: a recording kept in between has its name in the second list. A file an hour old is not one being sent.
  const old = await files.namesBefore(new Date(time - HOUR))
  if (old.length === 0) return
  const { rows } = await database.execute(sql`SELECT "file" FROM "exam_recordings" WHERE "file" IS NOT NULL`)
  const known = new Set((rows as { file: string }[]).map(({ file }) => file))
  for (const name of old) if (!known.has(name)) await files.remove(name)
}
