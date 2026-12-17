import type { HandInResult, RefusedWhy, SaveResult, SentLetter, WritingRequest, WritingView } from './types'

/** How long a request may take. After that it is broken off, so that it can be tried again. */
const PATIENCE = 10_000

/** The server doesn't do it for whoever asks now: they are signed out, or their account has no exam area any more. */
export class Refused extends Error {
  constructor(readonly why: RefusedWhy) {
    super(why)
  }
}

export const whyRefused = (error: unknown): null | RefusedWhy => (error instanceof Refused ? error.why : null)

/** Throws `Refused`, or anything else when there was no answer in time. */
async function ask<T>(request: WritingRequest): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE)
  try {
    // Every page has its language first in its address.
    const response = await fetch(`/${window.location.pathname.split('/')[1]}/exam/practise/writing/requests`, {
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

/** The task and the learner's letters as they are now; null when there is no such task. */
export const readWriting = (task: number) => ask<View>({ task, what: 'read' })
export const beginWriting = (task: number, mode: string) => ask<View>({ mode, task, what: 'begin' })
export const beginSecondVersion = (task: number) => ask<View>({ task, what: 'begin-second' })
export const saveLetter = (sent: SentLetter) => ask<SaveResult>({ sent, what: 'save' })
export const handInLetter = (task: number, sent: SentLetter) => ask<HandInResult & { view: View }>({ sent, task, what: 'hand-in' })
export const gradeLetterAgain = (task: number, letter: number) => ask<View>({ letter, task, what: 'grade-again' })
export const agreeToAi = (provider: string) => ask<{ kind: 'agreed' | 'failed' }>({ provider, what: 'agree' })
