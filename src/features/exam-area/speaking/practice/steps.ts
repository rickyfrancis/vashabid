import type { ExamTaskWithAnswers } from '@/features/exam/types'
import type { SpeakingStage } from '../run'

/** The parts that are practised alone, with recordings: Teil 3 needs a partner. */
export const recordedParts = ['sprechen-1', 'sprechen-2'] as const
export type RecordedPart = (typeof recordedParts)[number]
export const isRecordedPart = (part: string): part is RecordedPart => (recordedParts as readonly string[]).includes(part)

/** The parts practised alone and graded: Teil 1 and 2 with recordings, Teil 3 with the AI partner (#155). */
export const gradedParts = ['sprechen-1', 'sprechen-2', 'sprechen-3'] as const
export type GradedPart = (typeof gradedParts)[number]
export const isGradedPart = (part: string): part is GradedPart => (gradedParts as readonly string[]).includes(part)

/** One question of the examiner, which the learner answers in one recording, and what one could answer. */
export interface Step {
  model: string[]
  question: string
  stage: SpeakingStage
}

/** The steps of a task: every line of the examiner is a question, and the partner's lines after it a possible answer. */
export function stepsOf(script: ExamTaskWithAnswers['script']): Step[] {
  const steps: Step[] = []
  for (const { role, stage, text } of script) {
    if (role === 'examiner') steps.push({ model: [], question: text, stage })
    else steps.at(-1)?.model.push(text)
  }
  return steps
}

/** About two minutes for each step, as in the exam; the recording stops by itself then. */
export const MAX_STEP_SECONDS = 120

/** The sound of a recording is deleted this many days after sending at the latest; the transcript stays. */
export const SOUND_DAYS = 7
export const SOUND_MS = SOUND_DAYS * 24 * 60 * 60 * 1000

/**
 * Fewer words than this over the whole task are not sent to the AI: there is nothing to grade (fix 1). Lower than a
 * letter's 20, as spoken answers to a question can be short.
 */
export const MIN_SPOKEN_WORDS = 10
