import type { StoredRecording } from './repository'
import { SOUND_MS } from './steps'
import type { RecordingView } from './types'

/** A recording as its speaker sees it. */
export function recordingView({ confirmedAt, failure, file, heardText, id, revision, seconds, sentAt, text, transcription }: StoredRecording): RecordingView {
  return {
    confirmed: confirmedAt !== null,
    failure: transcription === 'failed' ? failure : null,
    hasSound: file !== null,
    heardText,
    id,
    revision,
    seconds,
    soundUntil: new Date(sentAt.getTime() + SOUND_MS).toISOString(),
    text: text ?? heardText,
    transcription,
  }
}
