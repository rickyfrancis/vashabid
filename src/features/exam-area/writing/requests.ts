import { examPath } from '@/features/exams/paths'
import { askPage } from '../ask-page'
import type { HandInResult, SaveResult, SentLetter, WritingRequest, WritingView } from './types'

export { Refused, whyRefused } from '../ask-page'

// The last save goes on when the page is left.
const ask = <T,>(request: WritingRequest, route = 'writing/requests', under?: string): Promise<T> =>
  askPage<T>(route, request, { keep: request.what === 'save', under })

type View = null | WritingView

// Each names the account that the page was made for (`account`): the server does nothing for another one.

/** The task and the learner's letters as they are now; null when there is no such task. */
export const readWriting = (account: number, task: number) => ask<View>({ account, task, what: 'read' })
export const beginWriting = (account: number, task: number, mode: string) => ask<View>({ account, mode, task, what: 'begin' })
export const beginSecondVersion = (account: number, task: number) => ask<View>({ account, task, what: 'begin-second' })
export const saveLetter = (account: number, sent: SentLetter) => ask<SaveResult>({ account, sent, what: 'save' })
export const handInLetter = (account: number, task: number, sent: SentLetter) => ask<HandInResult & { view: View }>({ account, sent, task, what: 'hand-in' })
export const gradeLetterAgain = (account: number, task: number, letter: number) => ask<View>({ account, letter, task, what: 'grade-again' })
export const agreeToAi = (account: number, provider: string) => ask<{ kind: 'agreed' | 'failed' }>({ account, provider, what: 'agree' })
/** A correction of a graded letter becomes a card (#147), or gets the chosen topic; the correction is read on the server. */
export const practiseCorrection = (account: number, task: number, letter: number, correction: number, topic: null | number) =>
  ask<View>({ account, correction, letter, task, topic, what: 'practise' })
export const takeBackCorrection = (account: number, task: number, letter: number, correction: number) =>
  ask<View>({ account, correction, letter, task, what: 'take-back' })
/** The letter is written by hand from now on (#157). */
export const writeByHand = (account: number, task: number, letter: number) => ask<View>({ account, letter, task, what: 'by-hand' })
export const removePhoto = (account: number, task: number, photo: number) => ask<View>({ account, photo, task, what: 'remove-photo' })
/** The photos are read in the background (#157). */
export const readPhotos = (account: number, task: number, letter: number) => ask<View>({ account, letter, task, what: 'read-photos' })
/** A person's points for a handed-in letter (#157); `not-taken`: they are not points the sheet has. */
export const enterPersonPoints = (account: number, task: number, letter: number, entered: unknown) =>
  ask<{ kind: 'not-taken' | 'saved'; view: View }>({ account, entered, letter, task, what: 'person-points' })
/** The learner types the letter from their pages; the page keeps the editor for it (review 1). */
export const typeItself = (account: number, task: number, letter: number) => ask<View>({ account, letter, task, what: 'type-itself' })

/** How a page keeps its letter: practice, or the letter of a mock exam (#151). */
export interface LetterConnection {
  handIn: (sent: SentLetter) => Promise<HandInResult & { view: View }>
  /** The mock exam whose letter this is; none for practice. */
  mock?: number
  load: () => Promise<View>
  save: (sent: SentLetter) => Promise<SaveResult>
}

/** The letter of a mock exam: handing it in ends Schreiben. */
export const mockConnection = (account: number, mock: number, task: number): LetterConnection => {
  const route = `${mock}/letter`
  return {
    handIn: (sent) => ask({ account, sent, task, what: 'hand-in' }, route, examPath('dtz-b1', 'mock')),
    load: () => ask({ account, task, what: 'read' }, route, examPath('dtz-b1', 'mock')),
    mock,
    save: (sent) => ask({ account, sent, what: 'save' }, route, examPath('dtz-b1', 'mock')),
  }
}
