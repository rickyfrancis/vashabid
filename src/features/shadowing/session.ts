/** The four steps of shadowing one sentence, in order (#87). */
export const shadowingSteps = ['listen', 'repeat', 'shadow', 'repeat-hidden'] as const
export type ShadowingStep = (typeof shadowingSteps)[number]

export const shadowingSpeeds = [1, 0.85, 0.75] as const
export type ShadowingSpeed = (typeof shadowingSpeeds)[number]

/**
 * What the session is doing:
 * - `intro`: nothing yet, the learner starts it.
 * - `playing`: the native recording plays.
 * - `blocked`: the browser refused to start it; the learner plays it.
 * - `pausing`: silence, for the learner to repeat.
 * - `asking`, `recording`, `saving`: the learner's attempt, from the question
 *   for the microphone to the finished recording.
 * - `comparing-native`, `comparing-attempt`: one after the other.
 * - `waiting`: nothing runs; the learner chooses what comes next.
 * - `done`: the sentence's four steps are finished; the learner goes on.
 * - `summary`: every sentence is over.
 */
export type ShadowingPhase =
  | 'asking'
  | 'blocked'
  | 'comparing-attempt'
  | 'comparing-native'
  | 'done'
  | 'intro'
  | 'pausing'
  | 'playing'
  | 'recording'
  | 'saving'
  | 'summary'
  | 'waiting'

/** What went wrong, for the learner to read; it stays until their next move. */
export type ShadowingNotice =
  | 'attempt-failed'
  | 'microphone-busy'
  | 'microphone-missing'
  | 'microphone-refused'
  | 'nothing-recorded'
  | 'recording-failed'

/** Why there is no attempt: the learner said no, there is no microphone or something else uses it, or nothing was recorded. */
export type NoAttemptReason = 'busy' | 'empty' | 'missing' | 'refused'

const noAttemptNotice: Record<NoAttemptReason, ShadowingNotice> = {
  busy: 'microphone-busy',
  empty: 'nothing-recorded',
  missing: 'microphone-missing',
  refused: 'microphone-refused',
}

export interface ShadowingState {
  /** How many sentences were left out because their recording did not load. */
  failed: number
  /** Whether there is an attempt at this sentence to compare with. */
  hasAttempt: boolean
  /** The sentence, from 0. */
  index: number
  /** The recording plays again and again where the learner listens or shadows. */
  loop: boolean
  notice: null | ShadowingNotice
  phase: ShadowingPhase
  /** Whether the recording has played to its end once in this step. */
  played: boolean
  /**
   * Counts what the player was told to do. It sends the number back with what
   * became of it, so news of something the learner has left behind is ignored.
   */
  run: number
  /** How long the sentence's recording is, once it has played. */
  seconds: number
  /** The sentences whose four steps are finished. */
  shadowed: readonly number[]
  speed: ShadowingSpeed
  step: ShadowingStep
  total: number
}

/** What the learner does. */
export type LearnerEvent =
  | { speed: ShadowingSpeed; type: 'set-speed' }
  | { type: 'compare' }
  | { type: 'next' }
  | { type: 'record' }
  | { type: 'replay' }
  | { type: 'skip' }
  | { type: 'start' }
  | { type: 'stop-recording' }
  | { type: 'toggle-loop' }

/** What became of something the player was told to do. */
export type PlayerEvent = { run: number } & (
  | { reason: NoAttemptReason; type: 'not-recorded' }
  | { seconds: number; type: 'ended' }
  | { type: 'blocked' }
  | { type: 'failed' }
  | { type: 'pause-over' }
  | { type: 'recorded' }
  | { type: 'recording' }
)

/**
 * - `continue`: more sentences have arrived for the summary with this `run`.
 * - `interrupt`: the learner leaves the page. Whatever they were waiting for
 *   is news of something left behind from then on, also if they come back.
 */
export type SessionEvent = { run: number; total: number; type: 'continue' } | { type: 'interrupt' } | LearnerEvent | PlayerEvent

/** What the player does in a state. */
export type SessionEffect =
  | { kind: 'none' }
  | { kind: 'pause'; ms: number }
  | { kind: 'play-attempt' }
  | { kind: 'play-native' }
  | { kind: 'record' }

export function startedSession(total: number): ShadowingState {
  return {
    failed: 0,
    hasAttempt: false,
    index: 0,
    loop: false,
    notice: null,
    phase: 'intro',
    played: false,
    run: 0,
    seconds: 0,
    shadowed: [],
    speed: 1,
    step: 'listen',
    total,
  }
}

/** The pause to repeat in: as long as the recording takes at this speed. */
export function pauseMs(seconds: number, speed: ShadowingSpeed): number {
  return Math.round((seconds / speed) * 1000)
}

export function effectOf(state: ShadowingState): SessionEffect {
  switch (state.phase) {
    case 'asking':
    case 'recording':
    case 'saving':
      return { kind: 'record' }
    case 'comparing-attempt':
      return { kind: 'play-attempt' }
    case 'comparing-native':
    case 'playing':
      return { kind: 'play-native' }
    case 'pausing':
      return { kind: 'pause', ms: pauseMs(state.seconds, state.speed) }
    default:
      return { kind: 'none' }
  }
}

/** The learner repeats in these steps, in the pause; in the others the recording plays. */
const isRepeating = (step: ShadowingStep) => step === 'repeat' || step === 'repeat-hidden'

/** Between the start and the summary. */
export const isUnderWay = (state: ShadowingState): boolean => state.phase !== 'intro' && state.phase !== 'summary'

/** Whether the current sentence's four steps are finished. */
export const isShadowed = (state: ShadowingState): boolean => state.shadowed.includes(state.index)

/** From the question for the microphone to the finished recording. */
export const isRecording = (state: ShadowingState): boolean => effectOf(state).kind === 'record'

/**
 * Whether the learner can go on: whenever they like in a pause, and from a
 * step that plays the recording once they have heard it to its end. To leave a
 * sentence before that, they skip it.
 */
export const canGoOn = (state: ShadowingState): boolean =>
  isUnderWay(state) && (isShadowed(state) || isRepeating(state.step) || state.played)

/** The state with something new to do for the player. */
const begin = (state: ShadowingState, changes: Partial<ShadowingState>): ShadowingState => ({
  ...state,
  ...changes,
  run: state.run + 1,
})

/** Does what the step is for: the pause to repeat in, or the recording. */
function beginStep(state: ShadowingState, step: ShadowingStep): ShadowingState {
  return begin(state, { phase: isRepeating(step) ? 'pausing' : 'playing', played: false, step })
}

function finishStep(state: ShadowingState): ShadowingState {
  const following = shadowingSteps[shadowingSteps.indexOf(state.step) + 1]
  if (following) return beginStep(state, following)
  return begin(state, { phase: 'done', shadowed: [...state.shadowed, state.index] })
}

function nextSentence(state: ShadowingState): ShadowingState {
  const left = { ...state, hasAttempt: false }
  if (state.index + 1 >= state.total) return begin(left, { phase: 'summary' })
  return beginStep({ ...left, index: state.index + 1, seconds: 0 }, 'listen')
}

/** Nothing runs any more: a finished sentence stays finished, another waits for the learner. */
const rest = (state: ShadowingState): ShadowingState => begin(state, { phase: isShadowed(state) ? 'done' : 'waiting' })

/** A recording has played to its end. */
function recordingOver(state: ShadowingState, seconds: number): ShadowingState {
  if (state.phase === 'comparing-attempt') return rest(state)

  const heard = { ...state, played: true, seconds }
  if (state.phase === 'comparing-native') return begin(heard, { phase: 'comparing-attempt' })
  if (isShadowed(state)) return rest(heard)
  if (isRepeating(state.step)) return begin(heard, { phase: 'pausing' })
  return state.loop ? begin(heard, { phase: 'playing' }) : finishStep(heard)
}

function notRecorded(state: ShadowingState, reason: NoAttemptReason): ShadowingState {
  const told = { ...state, notice: noAttemptNotice[reason] }
  return isShadowed(state) ? rest(told) : beginStep(told, state.step)
}

function recordingFailed(state: ShadowingState): ShadowingState {
  if (state.phase === 'comparing-attempt') return rest({ ...state, hasAttempt: false, notice: 'attempt-failed' })
  return nextSentence({ ...state, failed: state.failed + 1, notice: 'recording-failed' })
}

/** What an event of the learner makes of the session. */
function act(state: ShadowingState, event: LearnerEvent): ShadowingState {
  switch (event.type) {
    case 'set-speed':
      return { ...state, speed: event.speed }
    case 'toggle-loop':
      return { ...state, loop: !state.loop }
    case 'start':
      return state.phase === 'intro' ? beginStep(state, 'listen') : state
  }
  if (!isUnderWay(state)) return state

  const heeded = { ...state, notice: null }
  switch (event.type) {
    case 'compare':
      return state.hasAttempt && !isRecording(state) ? begin(heeded, { phase: 'comparing-native' }) : state
    case 'next':
      if (!canGoOn(state)) return state
      return isShadowed(state) ? nextSentence(heeded) : finishStep(heeded)
    case 'record':
      return isRecording(state) ? state : begin(heeded, { phase: 'asking' })
    case 'replay':
      return begin(heeded, { phase: 'playing' })
    case 'skip':
      return nextSentence(heeded)
    case 'stop-recording':
      return state.phase === 'recording' ? { ...state, phase: 'saving' } : state
  }
}

/** What the player's news makes of the session. */
function hear(state: ShadowingState, event: PlayerEvent): ShadowingState {
  if (event.run !== state.run) return state
  switch (event.type) {
    case 'blocked':
      return begin(state, { phase: 'blocked' })
    case 'ended':
      return recordingOver(state, event.seconds)
    case 'failed':
      return recordingFailed(state)
    case 'not-recorded':
      return notRecorded(state, event.reason)
    case 'pause-over':
      return finishStep(state)
    case 'recorded':
      return begin(state, { hasAttempt: true, phase: 'comparing-native' })
    case 'recording':
      return { ...state, phase: 'recording' }
  }
}

/** The learner goes on with other sentences, at the same speed. */
function goOn(state: ShadowingState, event: { run: number; total: number }): ShadowingState {
  if (state.phase !== 'summary' || event.run !== state.run) return state
  return beginStep({ ...startedSession(event.total), loop: state.loop, run: state.run, speed: state.speed }, 'listen')
}

/** The session is left: nothing runs, and nothing that arrives later is heeded. */
const leave = (state: ShadowingState): ShadowingState =>
  isUnderWay(state) ? rest({ ...state, hasAttempt: false }) : begin(state, {})

/** The session after an event. Pure: the player carries out `effectOf` what comes back. */
export function step(state: ShadowingState, event: SessionEvent): ShadowingState {
  if (event.type === 'continue') return goOn(state, event)
  if ('run' in event) return hear(state, event)
  if (event.type === 'interrupt') return leave(state)
  return act(state, event)
}
