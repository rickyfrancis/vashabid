import type { scriptStages } from '@/features/exam/parts'

/**
 * Speaking practice for two people at one device (#136), as a pure state machine: which step it is, who speaks and how
 * much time is left. It never reads a clock: each call gets the time, and what is left follows from when the clock was
 * started. So a locked phone or a tab in the background takes no time away and adds none.
 */
export type SpeakingPart = 'sprechen-1' | 'sprechen-2' | 'sprechen-3'
export type SpeakingStage = (typeof scriptStages)[number]
export type Speaker = 'A' | 'B' | 'both'

export interface SpeakingStep {
  seconds: number
  speaker: Speaker
  stage: SpeakingStage
}

/**
 * The stages of each part, with the seconds one person has. The exam gives two people about 16 minutes for all three
 * parts; how they are shared out here is ours.
 */
const stages: Record<SpeakingPart, { seconds: number; stage: SpeakingStage }[]> = {
  'sprechen-1': [{ seconds: 60, stage: '1A' }, { seconds: 60, stage: '1B' }],
  'sprechen-2': [{ seconds: 90, stage: '2A' }, { seconds: 90, stage: '2B' }],
  'sprechen-3': [{ seconds: 360, stage: '3' }],
}

export const speakingParts = Object.keys(stages) as SpeakingPart[]
export const isSpeakingPart = (part: string): part is SpeakingPart => part in stages

/** Part 3 is one conversation; in the others A does both stages, then B. */
export function speakingSteps(part: SpeakingPart): SpeakingStep[] {
  const speakers: Speaker[] = part === 'sprechen-3' ? ['both'] : ['A', 'B']
  return speakers.flatMap((speaker) => stages[part].map((stage) => ({ ...stage, speaker })))
}

export interface SpeakingRun {
  /** The step; one past the last when the task is finished. */
  index: number
  /** When the clock was started, in ms; null while it stands. */
  runningSince: null | number
  steps: SpeakingStep[]
  /** The ms of this step that went by before the clock was last started. */
  used: number
}

export const beginRun = (part: SpeakingPart): SpeakingRun => ({ index: 0, runningSince: null, steps: speakingSteps(part), used: 0 })

export const stepOf = (run: SpeakingRun): null | SpeakingStep => run.steps[run.index] ?? null
export const isFinished = (run: SpeakingRun): boolean => stepOf(run) === null

/** A device's clock can be set back; that counts as no time. */
const usedAt = (run: SpeakingRun, now: number) => run.used + (run.runningSince === null ? 0 : Math.max(0, now - run.runningSince))

/** The ms left of this step. At 0 nothing happens by itself: people finish their sentence and go on. */
export function timeLeft(run: SpeakingRun, now: number): number {
  const step = stepOf(run)
  return step ? Math.max(0, step.seconds * 1000 - usedAt(run, now)) : 0
}

export const start = (run: SpeakingRun, now: number): SpeakingRun =>
  run.runningSince !== null || isFinished(run) ? run : { ...run, runningSince: now }

export const pause = (run: SpeakingRun, now: number): SpeakingRun =>
  run.runningSince === null ? run : { ...run, runningSince: null, used: usedAt(run, now) }

/** Another step begins with its whole time, and its clock stands until somebody starts it. */
const goTo = (run: SpeakingRun, index: number): SpeakingRun =>
  index < 0 || index > run.steps.length ? run : { ...run, index, runningSince: null, used: 0 }

export const next = (run: SpeakingRun): SpeakingRun => goTo(run, run.index + 1)
export const back = (run: SpeakingRun): SpeakingRun => goTo(run, run.index - 1)
