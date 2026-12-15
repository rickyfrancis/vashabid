import { cleanText, httpsLink } from '@/lib/content'

/** Who speaks a recording and its license, as a page credits them (#54, ADR 0006). */
export interface RecordingCredit {
  /** The license by its short name (`CC BY-NC 4.0`). */
  license: null | string
  /** Its Creative Commons deed; null for a license Vashabid does not know. */
  licenseUrl: null | string
  speaker: null | string
  /** The speaker's page (https only). */
  speakerUrl: null | string
}

/** What a page needs to play a sentence's recording: the link and the credit to show with it. */
export interface SentenceRecording {
  /** Null without a recording, or where nothing is known about it. */
  recordingCredit: null | RecordingCredit
  recordingUrl: null | string
}

/** The stored fields of an example or a reading sentence that `toSentenceRecording` reads. */
interface StoredRecording {
  recordingAttributionUrl?: null | string
  recordingLicense?: null | string
  recordingSpeaker?: null | string
  recordingUrl?: null | string
}

/** The same fields for a repository's `select`, so a recording is never read without its credit. */
export const sentenceRecordingSelect = {
  recordingAttributionUrl: true,
  recordingLicense: true,
  recordingSpeaker: true,
  recordingUrl: true,
} as const satisfies Record<keyof StoredRecording, true>

/** The deeds of the licenses Wörter's recordings have. */
const licenseDeeds = new Map([
  ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  ['CC BY-NC 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/'],
])

function toRecordingCredit(sentence: StoredRecording): null | RecordingCredit {
  const license = cleanText(sentence.recordingLicense)
  const speaker = cleanText(sentence.recordingSpeaker)
  if (!license && !speaker) return null
  return {
    license,
    licenseUrl: (license && licenseDeeds.get(license)) ?? null,
    speaker,
    speakerUrl: httpsLink(sentence.recordingAttributionUrl),
  }
}

/** A sentence's recording with its credit, for every view model whose page plays it. */
export function toSentenceRecording(sentence: StoredRecording): SentenceRecording {
  const recordingUrl = cleanText(sentence.recordingUrl)
  return { recordingCredit: recordingUrl ? toRecordingCredit(sentence) : null, recordingUrl }
}
