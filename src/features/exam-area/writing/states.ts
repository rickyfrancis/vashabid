import type { AiFailure } from '@/lib/ai'

/** `practice`: with a plan and phrases. `exam`: only the task and the clock. */
export const submissionModes = ['practice', 'exam'] as const
export type SubmissionMode = (typeof submissionModes)[number]

/** `draft`: being written. `waiting`: handed in, to be graded. `running`: being graded. `failed`: without a grade, see `failure`. */
export const submissionStates = ['draft', 'waiting', 'running', 'done', 'failed'] as const
export type SubmissionState = (typeof submissionStates)[number]

/** Those of a letter written after a study letter (#264): it is a draft only on the learner's device. */
export const studyAttemptStates = ['waiting', 'running', 'done', 'failed'] as const satisfies readonly SubmissionState[]
export type StudyAttemptState = (typeof studyAttemptStates)[number]

/** `interrupted`: the server stopped while the letter was being graded, and the grade may have been paid for. */
export type GradingFailure = 'interrupted' | AiFailure
