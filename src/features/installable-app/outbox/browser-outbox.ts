import { sendSpokenRecording, type SpokenSendFailure } from '@/features/exam-area/speaking/practice/send'
import type { RecordingKind } from '@/features/exam-area/speaking/practice/states'
import { sheetLetterConnection } from '@/features/exam-area/sheets/ui/save'
import { mockConnection, readWriting, saveLetter } from '@/features/exam-area/writing/requests'
import { sendKeptLetter } from '@/features/exam-area/writing/send-kept-letter'
import type { SentLetter } from '@/features/exam-area/writing/types'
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

export async function sendRecordingItem({ account, payload }: OutboxItem): Promise<SendResult> {
  const { blob, ...facts } = payload as RecordingPayload
  let isOtherAccount = false
  const result = await sendSpokenRecording({ ...facts, account, onOtherAccount: () => void (isOtherAccount = true), recording: blob })
  if (isOtherAccount) return 'other-account'
  if (typeof result !== 'string') return 'sent'
  return MAY_WAIT.includes(result) ? 'retry' : 'refused'
}

/** Which letter waits; its text is what the letter keeper keeps in this browser. */
export interface LetterPayload {
  account: number
  id: number
  mock?: number
  /** The answer sheet whose letter it is (#260); then `task` is 0. */
  sheet?: number
  task: number
}

export async function sendLetterItem({ payload }: OutboxItem): Promise<SendResult> {
  const { account, id, mock, sheet, task } = payload as LetterPayload
  const handIn = () => Promise.reject()
  const connection = sheet
    ? { handIn, ...sheetLetterConnection(account, sheet) }
    : mock
      ? mockConnection(account, mock, task)
      : { handIn, load: () => readWriting(account, task), save: (sent: SentLetter) => saveLetter(account, sent) }
  return sendKeptLetter({ account, id, task }, connection)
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
    browser = new Outbox(store, { recording: sendRecordingItem, text: sendLetterItem })
  }
  return browser
}
