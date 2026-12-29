import { examPath } from '@/features/exams/paths'
import { askServer } from '../../item-tasks/ask-server'
import type { Changes } from '../../item-tasks/rules'
import type { AttemptReply } from '../../item-tasks/types'
import type { SheetResult } from '../types'

/** Sends the marks of a sheet, or the statements of its check, to their route. `atEnd` goes with the request that ends it. */
export const sendTo =
  <Value>(locale: string, sheet: number, route: 'answers' | 'check', atEnd?: { asked: readonly number[] }) =>
  (changes: Changes<Value>, end: boolean, signal: AbortSignal) =>
    askServer<AttemptReply<SheetResult, Value>>(
      `/${locale}${examPath('dtz-b1', 'practise', 'sheets', sheet, route)}`,
      { body: JSON.stringify({ answers: changes, end, ...(end ? atEnd : {}) }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
      signal,
    )

/** A new state of the sheet begins at its top. */
export const toTheTop = () => {
  document.documentElement.scrollTop = 0
}
