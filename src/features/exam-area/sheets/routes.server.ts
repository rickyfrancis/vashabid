import 'server-only'

import { examSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import type { WritingRequest } from '../writing/types'
import { answerPageRequest, bodyOf } from '../page-requests'
import type { Statement } from './check'
import type { Mark } from './pen'
import { sheetServiceFor, type SheetService } from './service'
import type { SheetResult } from './types'

/**
 * What the page of an answer sheet sends while it is answered and while it is checked: `answers`, each with when it was
 * given, `end` to hand in or to end the check, and with the latter `asked`, the numbers the check's page asked about. Routes and not server actions, as for the other attempts: a tap is
 * not to wait for the one before it. Somebody who may not be here learns why, so that the page stays with what is on it.
 */
async function answerSheet(
  request: Request,
  keep: (service: SheetService, sent: { answers: unknown; asked: unknown; end: boolean }, now: Date) => Promise<{ kind: string }>,
): Promise<Response> {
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
    const { answers, asked, end } = sent as { answers?: unknown; asked?: unknown; end?: unknown }
    const reply = await keep(sheetServiceFor(session.user), { answers, asked, end: end === true }, new Date())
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
  answerSheet(request, async (service, { answers, end }, now): Promise<Reply<Mark>> => {
    const id = Number(sheet)
    if (!end) return service.save(id, answers, now)
    const state = await service.handIn(id, answers, now)
    return state ? { kind: 'result', result: { state } } : { kind: 'gone' }
  })

export const answerSheetCheck = (request: Request, sheet: string): Promise<Response> =>
  answerSheet(request, async (service, { answers, asked, end }, now): Promise<Reply<null | Statement>> => {
    const id = Number(sheet)
    if (!end) return service.say(id, answers, now)
    const state = await service.finish(id, answers, asked, now)
    return state ? { kind: 'result', result: { state } } : { kind: 'gone' }
  })

type LetterAnswers = { [What in 'read' | 'save']: (service: SheetService, asked: Extract<WritingRequest, { what: What }>) => Promise<unknown> }

/** The letter of a sheet (#260): read and kept while its Schreiben is open. The sheet hands it in. */
export const answerSheetLetter = (request: Request, sheet: string): Promise<Response> => {
  const id = Number(sheet)
  const answers: LetterAnswers = {
    read: (service) => service.letterView(id, new Date()),
    save: (service, { sent }) => service.saveLetter(id, sent, new Date()),
  }
  return answerPageRequest(request, { answers, page: 'the letter of an answer sheet', serviceFor: (user) => sheetServiceFor(user) })
}
