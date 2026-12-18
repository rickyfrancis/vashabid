import 'server-only'

import type { SessionUser } from '@/features/auth/types'
import { oncePerProcess, SlidingWindowRateLimiter } from '@/lib/rate-limit'
import { answerPageRequest, badRequest, tooMany } from '../../page-requests'
import { conversationFor, type ConversationService } from './service'
import type { ConversationRequest } from './types'

/**
 * Per account and hour (fix 1, L1): each partner's turn may be asked for again twice, and each time costs a request to the
 * AI; far more than anybody practising needs.
 */
export const MAX_ASKS_AGAIN_PER_HOUR = 20
const asksAgain = oncePerProcess('partner-turns-asked-again-per-hour', () => new SlidingWindowRateLimiter({ limit: MAX_ASKS_AGAIN_PER_HOUR, windowMs: 60 * 60_000 }))

type Answers = {
  [What in ConversationRequest['what']]: (service: ConversationService, asked: Extract<ConversationRequest, { what: What }>, user: SessionUser) => Promise<unknown>
}

/** What the page of a conversation can ask for. The service checks everything it gets; each answers the page as it is now. */
const answers: Answers = {
  'ask-again': async (service, { answer, index, task }, user) => {
    const key = String(user.id)
    const { allowed, place } = asksAgain.consume(key)
    if (!allowed) return tooMany()
    // Counted only when the turn was asked for again.
    if (!(await service.askAgain(answer, index)) && place !== undefined) asksAgain.giveBack(key, place)
    return { view: await service.open(task) }
  },
  begin: async (service, { opener, task }) => ({ ...(await service.begin(task, opener)), view: await service.open(task) }),
  end: async (service, { answer, task }) => {
    await service.end(answer)
    return { view: await service.open(task) }
  },
  'grade-again': async (service, { answer, task }) => {
    await service.gradeAgain(answer)
    return { view: await service.open(task) }
  },
  /** The grade is not waited for. */
  'hand-in': async (service, { answer, task }) => ({ ...(await service.handIn(answer)), view: await service.open(task) }),
  read: async (service, { task }) => ({ view: await service.open(task) }),
  /** The partner's answer is not waited for: the page asks now and then. */
  send: async (service, { answer, index, recording, take, task, text }) =>
    typeof text === 'string' ? { ...(await service.send({ answer, index, recording: recording ?? null, take, text })), view: await service.open(task) } : badRequest(),
}

/** Answers the page of a conversation with the AI partner (#155): see `answerPageRequest`. */
export const answerConversationRequest = (request: Request): Promise<Response> =>
  answerPageRequest(request, { answers, page: 'a conversation page', serviceFor: (user) => conversationFor(user) })
