import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
import { ai } from '@/lib/ai'
import { writingServiceFor, type WritingService } from './service'
import type { WritingRequest } from './types'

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
  read: (service, { task }) => service.open(task),
  save: (service, { sent }) => service.save(sent),
}

const answer = (body: unknown, status = 200) => Response.json(body, { headers: { 'Cache-Control': 'private, no-store' }, status })

/**
 * Answers the page of a letter (`requests.ts`). It is a route and not server actions, because Next.js sends those one
 * after another and can't break one off: a save that hangs would hold up the next. Somebody who may not be here is told
 * why, as `notFound()` would replace the page and the text on it.
 */
export async function answerWritingRequest(request: Request): Promise<Response> {
  const session = await getSession()
  if (!session) return answer({ refused: 'signed-out' }, 404)
  if (!hasFeature(session.user, 'exam')) return answer({ refused: 'switched-off' }, 404)

  const asked = (await request.json().catch(() => null)) as null | WritingRequest
  if (!asked || !Object.hasOwn(answers, asked.what)) return answer({}, 400)
  const work = answers[asked.what] as (service: WritingService, asked: WritingRequest, user: SessionUser) => Promise<unknown>
  return answer(await work(writingServiceFor(session.user), asked, session.user))
}
