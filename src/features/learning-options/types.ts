import type { LearningSetup } from './options'

export type LearningOptionsFormState =
  | { setup: LearningSetup; status: 'saved' }
  | { status: 'idle' }
  | { status: 'invalid' }
