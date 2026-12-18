/** `waiting`: for the speech service. `running`: being transcribed. `failed`: without a transcript, see `failure`. */
export const transcriptionStates = ['waiting', 'running', 'done', 'failed'] as const
export type TranscriptionState = (typeof transcriptionStates)[number]

/** `step`: the answer to one question of the task. `again`: one of the better sentences, said again (not graded). */
export const recordingKinds = ['step', 'again'] as const
export type RecordingKind = (typeof recordingKinds)[number]
