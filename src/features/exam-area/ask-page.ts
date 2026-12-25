import { examPath } from '@/features/exams/paths'
import type { RefusedWhy } from './page-requests'

/** How long a request may take. After that it is broken off, so that it can be tried again. */
const PATIENCE = 10_000

/** The server doesn't do it for whoever asks now (`RefusedWhy`). */
export class Refused extends Error {
  constructor(readonly why: RefusedWhy) {
    super(why)
  }
}

export const whyRefused = (error: unknown): null | RefusedWhy => (error instanceof Refused ? error.why : null)

/**
 * Asks the route of a page of the exam area (`answerPageRequest`), such as `writing/requests`. Throws `Refused`, or
 * anything else when there was no answer in time. `keep`: the request goes on when the page is left. `under`: where the
 * route is, after the language (`examPath`): a mock exam's routes are not under practice (#151).
 */
export async function askPage<T>(
  route: string,
  request: { account: number; what: string },
  { keep = false, under = examPath('dtz-b1', 'practise') }: { keep?: boolean; under?: string } = {},
): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE)
  try {
    // Every page has its language first in its address.
    const response = await fetch(`/${window.location.pathname.split('/')[1]}${under}/${route}`, {
      body: JSON.stringify(request),
      headers: { 'Content-Type': 'application/json' },
      keepalive: keep,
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
