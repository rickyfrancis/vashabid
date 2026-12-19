import { sendSpokenRecording, type SpokenSendFailure } from '@/features/exam-area/speaking/practice/send'
import type { RecordingKind } from '@/features/exam-area/speaking/practice/states'
import { idbStore } from './idb-store'
import { memoryStore, Outbox, type OutboxItem, type SendResult } from './outbox'

/** What a recording that waits needs to be sent as it would have been. */
export interface RecordingPayload {
  answer: number
  blob: Blob
  index: number
  kind: RecordingKind
  locale: string
  seconds: number
  take: string
}

/** Never more than the server takes again, or a refusal that no new try changes. */
const MAY_WAIT: readonly SpokenSendFailure[] = ['lost-connection', 'send-failed', 'signed-out', 'still-sending', 'too-many']

export async function sendRecordingItem({ payload }: OutboxItem): Promise<SendResult> {
  const { blob, ...facts } = payload as RecordingPayload
  const result = await sendSpokenRecording({ ...facts, recording: blob })
  if (typeof result !== 'string') return 'sent'
  return MAY_WAIT.includes(result) ? 'retry' : 'refused'
}

let browser: Outbox | undefined

/** The outbox of this browser: in IndexedDB where there is one, in memory (until the page is left) where there is none. */
export function browserOutbox(): Outbox {
  if (!browser) {
    let store
    try {
      store = typeof indexedDB === 'undefined' ? memoryStore() : idbStore()
    } catch {
      store = memoryStore()
    }
    browser = new Outbox(store, { recording: sendRecordingItem })
  }
  return browser
}
