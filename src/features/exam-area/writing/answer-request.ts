import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
import { ai } from '@/lib/ai'
import { kindOf } from '@/lib/error-kind'
import { mockServiceFor } from '../mock/service'
import { writingServiceFor, type WritingService } from './service'
import type { RefusedWhy, WritingRequest } from './types'

type Answers = { [What in WritingRequest['what']]: (service: WritingService, asked: Extract<WritingRequest, { what: What }>, user: SessionUser) => Promise<unknown> }

/** What the page of a letter can ask for. The service checks everything it gets. */
const answers: Answers = {
  /** The learner agrees that their texts go to the provider the page named. */
  agree: async (_service, { provider }, user) => {
    if (!hasFeature(user, 'ai')) return { kind: 'failed' }
    return { kind: (await ai().giveConsent(user, provider)).kind === 'agreed' ? 'agreed' : 'failed' }
  },
  begin: async (service, { mode, task }) => {
    await service.begin(task, mode)
    return service.open(task)
  },
  'begin-second': async (service, { task }) => {
    await service.beginSecond(task)
    return service.open(task)
  },
  'grade-again': async (service, { letter, task }) => {
    await service.gradeAgain(letter)
    return service.open(task)
  },
  /** The grade is not waited for. */
  'hand-in': async (service, { sent, task }) => ({ ...(await service.handIn(sent)), view: await service.open(task) }),
  /** A correction becomes a card (#147), or gets the topic the learner chose. */
  practise: async (service, { correction, letter, task, topic }) => {
    await service.practise(letter, correction, topic)
    return service.open(task)
  },
  // While a grade is on its way, this is the page asking for it (#147).
  read: (service, { task }) => service.open(task, { whileGrading: 'skip-practice' }),
  save: (service, { sent }) => service.save(sent),
  'take-back': async (service, { correction, letter, task }) => {
    await service.takeBack(letter, correction)
    return service.open(task)
  },
}

/** The letter of a mock exam (#151): read, kept and handed in only while its Schreiben is open. */
async function answerMock(asked: null | WritingRequest, mock: number, user: SessionUser): Promise<Response> {
  if (!Number.isSafeInteger(mock) || mock < 1) return answer({}, 400)
  const service = mockServiceFor(user)
  const now = new Date()
  if (asked?.what === 'read') return answer(await service.letterView(mock, now))
  if (asked?.what === 'save') return answer(await service.saveLetter(mock, asked.sent, now))
  if (asked?.what === 'hand-in') return answer({ ...(await service.handInLetter(mock, asked.sent, now)), view: null })
  return answer({}, 400)
}

const answer = (body: unknown, status = 200) => Response.json(body, { headers: { 'Cache-Control': 'private, no-store' }, status })

const refuse = (refused: RefusedWhy) => answer({ refused }, 404)

/** Far more than the largest letter with its notes, even with every character escaped. */
const MAX_BODY_BYTES = 64 * 1024

/** The body as text, or null when it is larger than any letter: then no more of it is read. */
async function bodyOf(request: Request): Promise<null | string> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(parts))
}

const parsed = (body: string): null | WritingRequest => {
  try {
    return JSON.parse(body) as WritingRequest
  } catch {
    return null
  }
}

/**
 * Answers the page of a letter (`requests.ts`). It is a route and not server actions, because Next.js sends those one
 * after another and can't break one off: a save that hangs would hold up the next. Somebody who may not be here is told
 * why, as `notFound()` would replace the page and the text on it.
 *
 * The form of another site can't send JSON, and its scripts may not without our leave. What fails is logged by its kind
 * alone: the message of the database holds every value, and so the letter.
 */
export async function answerWritingRequest(request: Request, mock: null | number = null): Promise<Response> {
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
    if (mock !== null) return await answerMock(asked, mock, session.user)
    if (!asked || !Object.hasOwn(answers, asked.what)) return answer({}, 400)

    const work = answers[asked.what] as (service: WritingService, asked: WritingRequest, user: SessionUser) => Promise<unknown>
    return answer(await work(writingServiceFor(session.user), asked, session.user))
  } catch (error) {
    console.error(`A request of a letter page failed (${kindOf(error)}).`)
    return answer({}, 500)
  }
}
