import type { NoAttemptReason } from './session'

/** What became of an attempt. */
export interface AttemptHeard {
  onFail(reason: NoAttemptReason): void
  /** The microphone is on. */
  onStart(): void
  /** The recording is over, because it was stopped or the microphone went away. */
  onStop(recording: Blob): void
}

/** Records the learner's attempts, one at a time, in memory. */
export interface AttemptRecorder {
  /** Gives up the attempt; nothing is heard of it any more. */
  cancel(): void
  /** Asks for the microphone and records. */
  start(heard: AttemptHeard): void
  stop(): void
}
