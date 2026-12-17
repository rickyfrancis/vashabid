import 'server-only'

import { featureSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import { readingServiceFor } from './service'
import type { ReadingResult } from './types'

/**
 * What the page of a reading attempt sends: `answers`, and `end` to hand in. A route and not a server action: the page
 * can give up one that hangs, and Next.js would let the next action wait for it. Somebody who may not be here learns
 * why, so that the page stays with the answers in it. Next.js would log an error whole, so here only its kind is.
 */
export async function answerReading(request: Request, attempt: string): Promise<Response> {
  try {
    return await answer(request, attempt)
  } catch (error) {
    console.error(`Answers to a reading task could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

async function answer(request: Request, attempt: string): Promise<Response> {
  const { refused, session } = await featureSession('exam')
  if (!session) return privateJson({ kind: refused } satisfies AttemptReply<never>, 404)

  // A form on another site can send text, but not this.
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
  const sent: unknown = await request.json().catch(() => null)
  if (typeof sent !== 'object' || sent === null) return privateJson(null, 400)
  const { answers, end } = sent as { answers?: unknown; end?: unknown }

  const id = Number(attempt)
  const now = new Date()
  const service = readingServiceFor(session.user)
  if (end !== true) return privateJson((await service.items.save(id, answers, now)) satisfies AttemptReply<never>)
  const result = (await service.items.finish(id, answers, now)) ? await service.result(id, now) : null
  return privateJson((result ? { kind: 'result', result } : { kind: 'gone' }) satisfies AttemptReply<ReadingResult>)
}
