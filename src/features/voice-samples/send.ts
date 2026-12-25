import type { UploadAnswer } from './audio-route'
import { MAX_SAMPLE_BYTES, type VoiceSampleStep } from './steps'
import type { SentSample } from './types'
import { examPath } from '@/features/exams/paths'

/** Why a recording was not sent, as a text of `VoiceSamples.notices`. */
export type SendFailure = 'lost-connection' | 'not-agreed' | 'not-audio' | 'nothing-recorded' | 'send-failed' | 'signed-out' | 'still-sending' | 'switched-off' | 'too-large' | 'too-long'

/** A phone with a poor connection takes a while for a few megabytes. */
const PATIENCE_MS = 5 * 60 * 1000

/** Sends a recording; the learner has agreed and pressed the button. */
export async function sendRecording(
  { agreedAt, locale, recording, seconds, step }: {
    /** When the learner agreed; null when the server knows it from a sample sent before. */
    agreedAt: null | string
    locale: string
    recording: Blob
    seconds: number
    step: VoiceSampleStep
  },
): Promise<SendFailure | SentSample> {
  if (recording.size > MAX_SAMPLE_BYTES) return 'too-large'
  const facts = new URLSearchParams({ agreed: 'yes', seconds: String(seconds), size: String(recording.size), step, ...(agreedAt && { agreedAt }) })
  let response: Response
  let answer: null | UploadAnswer
  try {
    response = await fetch(`/${locale}${examPath('dtz-b1', 'voice-samples', 'audio')}?${facts}`, {
      body: recording,
      headers: { 'Content-Type': 'application/octet-stream' },
      method: 'POST',
      // Where only members see the site, whoever is signed out is sent to the sign-in page.
      redirect: 'manual',
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
    answer = await response.json().catch(() => null)
  } catch {
    return 'lost-connection'
  }
  if (answer && 'sample' in answer) return answer.sample
  if (answer?.reason === 'switched-off') return 'switched-off'
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 404) return 'signed-out'
  if (response.status === 413) return 'too-large'
  switch (answer?.reason) {
    case 'empty':
      return 'nothing-recorded'
    case 'incomplete':
      return 'lost-connection'
    case 'not-agreed':
    case 'not-audio':
    case 'still-sending':
    case 'too-long':
      return answer.reason
    default:
      return 'send-failed'
  }
}
