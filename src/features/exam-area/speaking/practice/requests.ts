import { askPage } from '../../ask-page'
import type { CorrectResult, HandInResult, PracticeView, SpeakingRequest } from './types'

type View = null | PracticeView
const ask = <T,>(request: SpeakingRequest): Promise<T> => askPage<T>('speaking/requests', request, { keep: request.what === 'correct' })

// Each names the account that the page was made for (`account`): the server does nothing for another one.

// `mock`: the mock exam whose task it is (#151); without, practice.

/** The task and the learner's latest answer as they are now; null when there is no such task. */
export const readPractice = (account: number, task: number, mock?: number) => ask<View>({ account, mock, task, what: 'read' })
export const beginPractice = (account: number, task: number, mock?: number) => ask<View>({ account, mock, task, what: 'begin' })
export const correctTranscript = (account: number, sent: { base: null | string; recording: number; revision: string; text: string }) =>
  ask<CorrectResult>({ account, sent, what: 'correct' })
export const transcribeAgain = (account: number, task: number, recording: number, mock?: number) =>
  ask<View>({ account, mock, recording, task, what: 'transcribe-again' })
export const handInSpoken = (account: number, task: number, answer: number, mock?: number) =>
  ask<HandInResult & { view: View }>({ account, answer, mock, task, what: 'hand-in' })
export const gradeSpokenAgain = (account: number, task: number, answer: number, mock?: number) => ask<View>({ account, answer, mock, task, what: 'grade-again' })
