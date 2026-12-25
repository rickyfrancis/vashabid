import { MAX_SAMPLE_BYTES } from '@/features/voice-samples/steps'
import type { RecordingKind } from './states'
import type { RecordRefusal, RecordResult } from './types'
import { examPath } from '@/features/exams/paths'

/** Why a recording was not taken. `lost-connection` and the like: it is still in the page, to be sent again. */
export type SpokenSendFailure = 'lost-connection' | 'send-failed' | 'signed-out' | 'still-sending' | 'too-many' | RecordRefusal

/** A phone with a poor connection takes a while for a few megabytes. */
const PATIENCE_MS = 5 * 60 * 1000

/**
 * Sends the recording of a step, or of a better sentence said again. `take` names it: sent again after a lost answer, the
 * server keeps it once.
 */
export async function sendSpokenRecording({ account, answer, index, kind, locale, onOtherAccount, recording, seconds, take }: {
  /** The marker of the account a recording waited for (#169). */
  account?: string
  /** Told when somebody else is signed in now; the answer is then `signed-out`. */
  onOtherAccount?: () => void
  answer: number
  index: number
  kind: RecordingKind
  locale: string
  recording: Blob
  seconds: number
  take: string
}): Promise<Extract<RecordResult, { kind: 'recorded' }> | SpokenSendFailure> {
  if (recording.size > MAX_SAMPLE_BYTES) return 'too-large'
  const facts = new URLSearchParams({ answer: String(answer), index: String(index), kind, seconds: String(seconds), size: String(recording.size), take })
  let response: Response
  let result: null | RecordResult | { kind: 'refused'; reason: 'incomplete' | 'other-account' | 'still-sending' | 'too-many' }
  try {
    response = await fetch(`/${locale}${examPath('dtz-b1', 'practise', 'speaking', 'recordings')}?${facts}`, {
      body: recording,
      headers: { 'Content-Type': 'application/octet-stream', ...(account ? { 'x-vb-account': account } : {}) },
      method: 'POST',
      // Where only members see the site, whoever is signed out is sent to the sign-in page.
      redirect: 'manual',
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
    result = await response.json().catch(() => null)
  } catch {
    return 'lost-connection'
  }
  if (result?.kind === 'recorded') return result
  // Signed out, or somebody else has signed in since.
  if (response.type === 'opaqueredirect' || response.status === 404) return 'signed-out'
  if (response.status === 413) return 'too-large'
  if (result?.kind !== 'refused') return 'send-failed'
  // Somebody else has signed in since it was recorded (#169).
  if (result.reason === 'other-account') {
    onOtherAccount?.()
    return 'signed-out'
  }
  return result.reason === 'incomplete' ? 'lost-connection' : result.reason
}
