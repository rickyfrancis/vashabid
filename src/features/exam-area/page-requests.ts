import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
import { kindOf } from '@/lib/error-kind'

/** Why the server does nothing for whoever asks. `other-account`: somebody else has signed in in this browser since. */
export type RefusedWhy = 'other-account' | 'signed-out' | 'switched-off'

/** What a page asks: `account` is the one the page was made for. */
export interface PageRequest {
  account: number
  what: string
}

const answer = (body: unknown, status = 200) => Response.json(body, { headers: { 'Cache-Control': 'private, no-store' }, status })

const refuse = (refused: RefusedWhy) => answer({ refused }, 404)

/** For an answer of `answerPageRequest`: the request lacks what it needs. */
export const badRequest = () => answer({}, 400)

/** For an answer of `answerPageRequest`: the learner has asked for this too often lately (`Problem` `too-many`). */
export const tooMany = () => answer({ refused: 'too-many' }, 429)

/** Far more than the largest letter with its notes, even with every character escaped. */
const MAX_BODY_BYTES = 64 * 1024

/** The body as text, or null when it is larger than any letter: then no more of it is read. */
/** The body as text, read no further than `max` bytes; null when it is longer. */
export async function bodyOf(request: Request, max = MAX_BODY_BYTES): Promise<null | string> {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(parts))
}

const parsed = (body: string): null | PageRequest => {
  try {
    return JSON.parse(body) as PageRequest
  } catch {
    return null
  }
}

/**
 * Answers a page of the exam area that keeps what a learner enters: a letter (#140), a transcript (#149). It is a route
 * and not server actions, because Next.js sends those one after another and can't break one off: a save that hangs would
 * hold up the next. Somebody who may not be here is told why, as `notFound()` would replace the page and the text on it.
 *
 * The form of another site can't send JSON, and its scripts may not without our leave. What fails is logged by its kind
 * alone: the message of the database holds every value, and so what the learner wrote or said.
 */
export async function answerPageRequest<Service>(
  request: Request,
  {
    answers,
    page,
    serviceFor,
  }: {
    answers: Record<string, (service: Service, asked: never, user: SessionUser) => Promise<unknown>>
    /** For the log: "a letter page". */
    page: string
    serviceFor: (user: SessionUser) => Service
  },
): Promise<Response> {
  try {
    const session = await getSession()
    if (!session) return refuse('signed-out')
    const isJson = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json'
    const body = isJson ? await bodyOf(request) : ''
    if (body === null) return answer({}, 413)
    const asked = isJson ? parsed(body) : null
    // Somebody else has signed in since the page was made.
    if (asked && asked.account !== Number(session.user.id)) return refuse('other-account')
    if (!hasFeature(session.user, 'exam')) return refuse('switched-off')
    if (!isJson) return answer({}, 415)
    if (!asked || typeof asked.what !== 'string' || !Object.hasOwn(answers, asked.what)) return answer({}, 400)

    const work = answers[asked.what] as (service: Service, asked: PageRequest, user: SessionUser) => Promise<unknown>
    const result = await work(serviceFor(session.user), asked, session.user)
    // An answer that is a refusal of its own, such as `tooMany`.
    return result instanceof Response ? result : answer(result)
  } catch (error) {
    console.error(`A request of ${page} failed (${kindOf(error)}).`)
    return answer({}, 500)
  }
}
