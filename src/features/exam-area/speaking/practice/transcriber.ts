import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { VoiceSampleFiles } from '@/features/voice-samples/files'
import { databaseOf } from '@/lib/ai/spending'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { oncePerProcess } from '@/lib/rate-limit'
import { speech as sharedSpeech, type SpeechResult, type SpeechToText } from '@/lib/speech'
import { speakingFiles } from './files'

/** How long a recording stays with a server that says nothing. It says something three times as often. */
const LEASE_MS = 2 * 60_000

/** The leases of the recordings that this server is transcribing, whichever copy of this module does. */
const atWork = oncePerProcess('recordings-being-transcribed', () => new Set<string>())

interface Claimed {
  file: null | string
  id: number
  kind: string
  lease: string
}

/**
 * Transcribes the recordings that wait (#149), outside of any page request: the speech service takes one at a time, and
 * two minutes of speech take about 40 seconds. A recording is taken with a lease, which is renewed while the service
 * works, so that no two servers take the same one; one whose lease ran out waits again, as asking again costs nothing.
 * All of the state is in the database: the start of the server has its own copy of every module.
 */
export class TranscriptionRunner {
  private readonly files: VoiceSampleFiles
  private readonly leaseMs: number
  private readonly payload: () => Promise<Payload>
  private readonly speech: () => null | SpeechToText

  constructor({
    files = speakingFiles(),
    leaseMs = LEASE_MS,
    payload = getPayloadClient,
    speech,
  }: { files?: VoiceSampleFiles; leaseMs?: number; payload?: () => Promise<Payload>; speech: () => null | SpeechToText }) {
    this.files = files
    this.leaseMs = leaseMs
    this.payload = payload
    this.speech = speech
  }

  /** Transcribes until no recording waits. Never throws; what is left over is found by the next run. */
  async work(): Promise<void> {
    const speech = this.speech()
    if (!speech) return
    try {
      await this.takeBack()
      for (let claimed = await this.claim(); claimed; claimed = await this.claim()) await this.transcribe(speech, claimed)
    } catch (error) {
      console.error(`Recordings could not be transcribed (${kindOf(error)}).`)
    }
  }

  private async run(query: SQL): Promise<Record<string, unknown>[]> {
    return (await databaseOf(await this.payload()).execute(query)).rows as Record<string, unknown>[]
  }

  private get leaseEnd(): SQL {
    return sql`now() + ${this.leaseMs / 1_000} * interval '1 second'`
  }

  private async takeBack(): Promise<void> {
    await this.run(sql`
      UPDATE "exam_recordings" SET "transcription" = 'waiting', "lease" = NULL, "updated_at" = now()
      WHERE "transcription" = 'running' AND "lease_until" < now() AND NOT "lease" = ANY(${sql.param([...atWork])}::text[])
    `)
  }

  private async claim(): Promise<Claimed | null> {
    const lease = crypto.randomUUID()
    const [row] = await this.run(sql`
      UPDATE "exam_recordings" SET "transcription" = 'running', "lease" = ${lease}, "lease_until" = ${this.leaseEnd}, "updated_at" = now()
      WHERE "id" = (SELECT "id" FROM "exam_recordings" WHERE "transcription" = 'waiting' ORDER BY "updated_at", "id" LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING "id", "file", "kind"
    `)
    return row ? { file: (row.file as null | string) ?? null, id: Number(row.id), kind: String(row.kind), lease } : null
  }

  private async transcribe(speech: SpeechToText, claimed: Claimed): Promise<void> {
    atWork.add(claimed.lease)
    // One that fails is made up for by the next.
    const renewal = setInterval(() => void this.renew(claimed).catch(() => {}), this.leaseMs / 3)
    try {
      const bytes = claimed.file ? await this.files.read(claimed.file) : null
      const result: SpeechResult | { kind: 'gone' } = bytes ? await speech.transcribe(new Uint8Array(bytes)) : { kind: 'gone' }
      await this.keep(claimed, result)
    } finally {
      clearInterval(renewal)
      atWork.delete(claimed.lease)
    }
  }

  private async renew({ lease }: Claimed): Promise<void> {
    await this.run(sql`UPDATE "exam_recordings" SET "lease_until" = ${this.leaseEnd} WHERE "lease" = ${lease} AND "transcription" = 'running'`)
  }

  /**
   * Stores what came of it, if the recording is still this lease's: one recorded again meanwhile has a new one. A better
   * sentence said again needs its sound no longer: nobody corrects it.
   */
  private async keep({ file, id, kind, lease }: Claimed, result: SpeechResult | { kind: 'gone' }): Promise<void> {
    const outcome =
      result.kind === 'heard'
        ? sql`"transcription" = 'done', "failure" = NULL, "heard_text" = ${result.heard.text}, "revision" = ${lease},
            "heard" = ${JSON.stringify({ languageProbability: result.heard.languageProbability, seconds: result.heard.seconds, words: result.heard.words })}::jsonb`
        : sql`"transcription" = 'failed', "failure" = ${result.kind}`
    const dropSound = result.kind === 'heard' && kind === 'again'
    const sound = dropSound ? sql`, "file" = NULL, "audio_gone_at" = now()` : sql``
    const store = () => this.run(sql`UPDATE "exam_recordings" SET ${outcome}${sound}, "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease} RETURNING "id"`)
    const stored = await store().catch(store)
    if (dropSound && stored.length > 0 && file) await this.files.remove(file)
  }
}

/** The runner of this installation. */
export const transcriptionRunner = () => new TranscriptionRunner({ speech: sharedSpeech })
