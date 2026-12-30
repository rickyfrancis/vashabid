import { examPath } from '@/features/exams/paths'
import { askServer } from '../../item-tasks/ask-server'
import type { Changes } from '../../item-tasks/rules'
import type { AttemptReply } from '../../item-tasks/types'
import type { SheetLetterView, SheetResult } from '../types'
import { askPage } from '../../ask-page'
import type { SaveResult, SentLetter } from '../../writing/types'

/** Sends the marks of a sheet, or the statements of its check, to their route. `atEnd` goes with the request that ends it. */
export const sendTo =
  <Value>(locale: string, sheet: number, route: 'answers' | 'check', atEnd?: { asked: readonly number[] }) =>
  (changes: Changes<Value>, end: boolean, signal: AbortSignal) =>
    askServer<AttemptReply<SheetResult, Value>>(
      `/${locale}${examPath('dtz-b1', 'practise', 'sheets', sheet, route)}`,
      { body: JSON.stringify({ answers: changes, end, ...(end ? atEnd : {}) }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
      signal,
    )

/** How a page keeps the letter of a sheet (#260): read and saved at the sheet's own route. The sheet hands it in. */
export function sheetLetterConnection(account: number, sheet: number) {
  const under = examPath('dtz-b1', 'practise', 'sheets')
  const route = `${sheet}/letter`
  return {
    load: () => askPage<null | SheetLetterView>(route, { account, what: 'read' }, { under }),
    // The last save goes on when the page is left.
    save: (sent: SentLetter) => askPage<SaveResult>(route, { account, sent, what: 'save' } as { account: number; what: string }, { keep: true, under }),
  }
}
