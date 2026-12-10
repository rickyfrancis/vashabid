import type { SetReadOutcome } from './read-marks'

/** A reading sentence's read toggle: nothing yet, or the outcome of the last save. */
export interface ReadMarkFormState {
  status: 'idle' | SetReadOutcome
}
