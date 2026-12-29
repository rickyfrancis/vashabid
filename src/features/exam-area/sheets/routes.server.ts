import 'server-only'

import { examSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import { bodyOf } from '../page-requests'
import type { Statement } from './check'
import type { Mark } from './pen'
import { sheetServiceFor, type SheetService } from './service'
import type { SheetResult } from './types'

/**
 * What the page of an answer sheet sends while it is answered and while it is checked: `answers`, each with when it was
 * given, and `end` to hand in or to end the check. Routes and not server actions, as for the other attempts: a tap is
 * not to wait for the one before it. Somebody who may not be here learns why, so that the page stays with what is on it.
 */
async function answerSheet(request: Request, keep: (service: SheetService, answers: unknown, end: boolean, now: Date) => Promise<{ kind: string }>): Promise<Response> {
  try {
    const { refused, session } = await examSession('dtz-b1')
    if (!session) return privateJson({ kind: refused } satisfies AttemptReply<never>, 404)
    // A form on another site can send text, but not this.
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
    // Far more than all 45 questions.
    const body = await bodyOf(request)
    if (body === null) return privateJson(null, 413)
    let sent: unknown = null
    try {
      sent = JSON.parse(body)
    } catch {}
    if (typeof sent !== 'object' || sent === null) return privateJson(null, 400)
    const { answers, end } = sent as { answers?: unknown; end?: unknown }
    const reply = await keep(sheetServiceFor(session.user), answers, end === true, new Date())
    // No sheet of this learner's, whoever else's it may be: not found.
    return privateJson(reply, reply.kind === 'gone' ? 404 : 200)
  } catch (error) {
    // Next.js would log an error whole, so here only its kind is.
    console.error(`Marks of an answer sheet could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

type Reply<Value> = AttemptReply<SheetResult, Value>

export const answerSheetMarks = (request: Request, sheet: string): Promise<Response> =>
  answerSheet(request, async (service, answers, end, now): Promise<Reply<Mark>> => {
    const id = Number(sheet)
    if (!end) return service.save(id, answers, now)
    const state = await service.handIn(id, answers, now)
    return state ? { kind: 'result', result: { state } } : { kind: 'gone' }
  })

export const answerSheetCheck = (request: Request, sheet: string): Promise<Response> =>
  answerSheet(request, async (service, answers, end, now): Promise<Reply<null | Statement>> => {
    const id = Number(sheet)
    if (!end) return service.say(id, answers, now)
    return (await service.finish(id, answers, now)) ? { kind: 'result', result: { state: 'finished' } } : { kind: 'gone' }
  })
