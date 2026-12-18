import type { HandInResult, RefusedWhy, SaveResult, SentLetter, WritingRequest, WritingView } from './types'

/** How long a request may take. After that it is broken off, so that it can be tried again. */
const PATIENCE = 10_000

/** The server doesn't do it for whoever asks now (`RefusedWhy`). */
export class Refused extends Error {
  constructor(readonly why: RefusedWhy) {
    super(why)
  }
}

export const whyRefused = (error: unknown): null | RefusedWhy => (error instanceof Refused ? error.why : null)

/** Throws `Refused`, or anything else when there was no answer in time. `path`: where the page asks, after its language. */
async function ask<T>(request: WritingRequest, path = 'exam/practise/writing/requests'): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE)
  try {
    // Every page has its language first in its address.
    const response = await fetch(`/${window.location.pathname.split('/')[1]}/${path}`, {
      body: JSON.stringify(request),
      headers: { 'Content-Type': 'application/json' },
      // The last save goes on when the page is left.
      keepalive: request.what === 'save',
      method: 'POST',
      redirect: 'manual',
      signal: stop.signal,
    })
    // A site for members only sends everybody else to the sign-in page.
    if (response.type === 'opaqueredirect') throw new Refused('signed-out')
    const answer = await response.json()
    if (response.ok) return answer
    if (answer.refused) throw new Refused(answer.refused)
    throw new Error(`The server answered ${response.status}`)
  } finally {
    clearTimeout(timer)
  }
}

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

/** How a page keeps its letter: practice, or the letter of a mock exam (#151). */
export interface LetterConnection {
  handIn: (sent: SentLetter) => Promise<HandInResult & { view: View }>
  load: () => Promise<View>
  save: (sent: SentLetter) => Promise<SaveResult>
}

/** The letter of a mock exam: handing it in ends Schreiben. */
export const mockConnection = (account: number, mock: number, task: number): LetterConnection => {
  const path = `exam/mock/${mock}/letter`
  return {
    handIn: (sent) => ask({ account, sent, task, what: 'hand-in' }, path),
    load: () => ask({ account, task, what: 'read' }, path),
    save: (sent) => ask({ account, sent, what: 'save' }, path),
  }
}
