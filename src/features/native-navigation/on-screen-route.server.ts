import 'server-only'

import { z } from 'zod'

import { hasExam } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { handInOverdue } from '@/features/exam-area/overdue'
import { keepSealedPlan } from '@/features/exam-area/today.server'
import { getLearnerState } from '@/features/learning/learner-state.server'
import { kindOf } from '@/lib/error-kind'
import { privateJson } from '@/lib/private-json'
import type { OnScreenRequest } from './on-screen-request'

/** Far more than a sealed plan takes. */
const asked = z.object({ plan: z.string().max(50_000).optional(), snapshot: z.boolean().optional() }) satisfies z.ZodType<OnScreenRequest>

/**
 * What a page asks once it is on the learner's screen (#221): to store what it showed without storing it. The learner is
 * the session's; of the request only the plan counts, which the server sealed itself. Safe to repeat and twice at once.
 * JSON only, which a form on another site cannot send.
 */
export async function onScreen(request: Request): Promise<Response> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
  try {
    const session = await getSession()
    if (!session) return privateJson(null, 401)
    const body = asked.safeParse(await request.json().catch(() => null))
    if (!body.success) return privateJson(null, 400)
    const now = new Date()
    await handInOverdue(session.user, now)
    if (body.data.snapshot) await getLearnerState()
    if (body.data.plan && hasExam(session.user, 'dtz-b1')) await keepSealedPlan(session, body.data.plan, now)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 204 })
  } catch (error) {
    console.error(`What a page showed could not be stored (${kindOf(error)}).`)
    return privateJson(null, 500)
  }
}
