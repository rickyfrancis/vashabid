import type { SetDoneOutcome } from './grammar-progress-service'

/** The mark-done form on a topic page: nothing yet, or the outcome of the last save. */
export interface GrammarDoneFormState {
  status: SetDoneOutcome | 'idle'
}
