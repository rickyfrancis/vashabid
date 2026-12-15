import { cleanText, httpsLink } from '@/lib/content'

/**
 * The credit of a sentence recording (#54, ADR 0006): who speaks it, its
 * license and where the speaker is named. Word recordings have none in
 * Wörter: their credit is their Wikimedia Commons page.
 */
export interface PreparedRecordingCredit {
  /** Where the recording is attributed: Wörter's link, else the speaker's Tatoeba profile. */
  recordingAttributionUrl: null | string
  /** The license as Wörter names it (`CC BY-NC 4.0`). */
  recordingLicense: null | string
  recordingSpeaker: null | string
}

/** The columns every Wörter table with sentence recordings has. */
export interface RecordingColumns {
  audio_attribution_url: null | string
  audio_by: null | string
  audio_license: null | string
  audio_url: null | string
}

const noCredit: PreparedRecordingCredit = {
  recordingAttributionUrl: null,
  recordingLicense: null,
  recordingSpeaker: null,
}

function tatoebaProfile(speaker: string): string {
  return `https://tatoeba.org/en/user/profile/${encodeURIComponent(speaker)}`
}

/** prepare: a row's recording credit; none without a recording. */
export function readRecordingCredit(row: RecordingColumns): PreparedRecordingCredit {
  if (!cleanText(row.audio_url)) return noCredit
  const speaker = cleanText(row.audio_by)
  return {
    recordingAttributionUrl: httpsLink(row.audio_attribution_url) ?? (speaker && tatoebaProfile(speaker)),
    recordingLicense: cleanText(row.audio_license),
    recordingSpeaker: speaker,
  }
}

/** What the import writes: the credit, null where there is none (or the bundle was prepared before #54). */
export function recordingCreditData(sentence: Partial<PreparedRecordingCredit>): PreparedRecordingCredit {
  return {
    recordingAttributionUrl: sentence.recordingAttributionUrl ?? null,
    recordingLicense: sentence.recordingLicense ?? null,
    recordingSpeaker: sentence.recordingSpeaker ?? null,
  }
}

/**
 * The credit as plain values for the fingerprint, each field only where it
 * holds something: a sentence without a recording keeps the fingerprint it
 * had before #54.
 */
export function recordingCreditValues(source: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.keys(noCredit).flatMap((field) => {
      const value = source[field]
      return typeof value === 'string' && value !== '' ? [[field, value] as const] : []
    }),
  )
}
