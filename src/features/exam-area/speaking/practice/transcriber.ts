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

/**
 * The run of this process, whichever copy of this module started it: the speech service takes one recording at a time,
 * so one run sends one after the other. A start while it runs asks it to look once more before it ends.
 */
const inProcess = oncePerProcess('transcription-run', () => ({ again: false, running: null as null | Promise<void> }))

/**
 * How often the service may fail on a recording while it works (an error, a timeout, a bad answer) before it counts as
 * failed. A service that can't be reached, is loading or has a full queue uses up no try.
 */
export const MAX_TRIES = 5
/** The wait before the next try, doubled each time: 1, 2, 4 and 8 minutes. */
const FIRST_WAIT_SECONDS = 60

interface Claimed {
  file: null | string
  id: number
  kind: string
  lease: string
  /** How long the page said the recording is. */
  seconds: number
}

/**
 * Whether what the service heard is as long as the page said, give or take how browsers measure: a page that says less
 * than it sends gets nothing (fix 1).
 */
const isAsLong = (heard: number, said: number) => Math.abs(heard - said) <= Math.max(10, said / 2)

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

  /**
   * Transcribes until no recording waits, one at a time in this process: a start while a run is on joins it. Never
   * throws; what is left over is found by the next run.
   */
  work(): Promise<void> {
    if (inProcess.running) {
      inProcess.again = true
      return inProcess.running
    }
    const running = (async () => {
      do {
        inProcess.again = false
        await this.workOnce()
      } while (inProcess.again)
    })().finally(() => {
      inProcess.running = null
    })
    inProcess.running = running
    return running
  }

  private async workOnce(): Promise<void> {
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
      WHERE "id" = (
        SELECT "id" FROM "exam_recordings" WHERE "transcription" = 'waiting' AND ("try_after" IS NULL OR "try_after" <= now())
          -- Only of learners who may use the exam area now, as hasFeature says; the others wait for that (fix 1).
          AND EXISTS (
            SELECT 1 FROM "users" JOIN "users_features" ON "users_features"."parent_id" = "users"."id" AND "users_features"."value" = 'exam'
            WHERE "users"."id" = "exam_recordings"."learner_id" AND "users"."account_status" = 'active'
          )
        ORDER BY "updated_at", "id" LIMIT 1 FOR UPDATE OF "exam_recordings" SKIP LOCKED
      )
      RETURNING "id", "file", "kind", "seconds"
    `)
    return row ? { file: (row.file as null | string) ?? null, id: Number(row.id), kind: String(row.kind), lease, seconds: Number(row.seconds) } : null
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
  private async keep({ file, id, kind, lease, seconds }: Claimed, heardOrNot: SpeechResult | { kind: 'gone' }): Promise<void> {
    const result = heardOrNot.kind === 'heard' && !isAsLong(heardOrNot.heard.seconds, seconds) ? { kind: 'wrong-length' as const } : heardOrNot
    const outcome =
      result.kind === 'heard'
        ? sql`"transcription" = 'done', "failure" = NULL, "heard_text" = ${result.heard.text}, "revision" = ${lease},
            "heard" = ${JSON.stringify({ languageProbability: result.heard.languageProbability, seconds: result.heard.seconds, words: result.heard.words })}::jsonb`
        : result.kind === 'not-audio' || result.kind === 'too-long' || result.kind === 'wrong-length' || result.kind === 'gone'
          ? sql`"transcription" = 'failed', "failure" = ${result.kind}`
          : result.kind === 'not-available'
            ? // Unreachable, loading or its queue full: no try used up however long that lasts (fix 2). The next comes after as
              // long as the recording has waited, from 1 to 8 minutes.
              sql`"transcription" = 'waiting', "failure" = NULL,
                "try_after" = now() + LEAST(GREATEST(now() - "sent_at", interval '1 minute'), interval '8 minutes')`
            : // Out of order or slow while it worked on it: later, unless it was the last try.
            sql`"transcription" = CASE WHEN COALESCE("tries", 0) + 1 >= ${MAX_TRIES} THEN 'failed' ELSE 'waiting' END::enum_exam_recordings_transcription,
              "failure" = CASE WHEN COALESCE("tries", 0) + 1 >= ${MAX_TRIES} THEN ${result.kind} END, "tries" = COALESCE("tries", 0) + 1,
              "try_after" = now() + ${FIRST_WAIT_SECONDS} * power(2, COALESCE("tries", 0)) * interval '1 second'`
    const dropSound = result.kind === 'heard' && kind === 'again'
    const sound = dropSound ? sql`, "file" = NULL, "audio_gone_at" = now()` : sql``
    const store = () => this.run(sql`UPDATE "exam_recordings" SET ${outcome}${sound}, "lease" = NULL, "updated_at" = now() WHERE "id" = ${id} AND "lease" = ${lease} RETURNING "id"`)
    const stored = await store().catch(store)
    if (dropSound && stored.length > 0 && file) await this.files.remove(file)
  }
}

/** The runner of this installation. */
export const transcriptionRunner = () => new TranscriptionRunner({ speech: sharedSpeech })
