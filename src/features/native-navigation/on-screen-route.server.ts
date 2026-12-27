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

/** Runs each step, also when one before it failed; true when all did what they should. */
async function each(steps: (() => Promise<unknown>)[]): Promise<boolean> {
  let allDone = true
  for (const step of steps) {
    try {
      await step()
    } catch (error) {
      allDone = false
      console.error(`What a page showed could not be stored (${kindOf(error)}).`)
    }
  }
  return allDone
}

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
    const { plan, snapshot } = body.data
    const now = new Date()
    // Another plan is stored than the page shows, which is then rendered anew.
    let planDiffers = false
    const allDone = await each([
      // First: a page shown from the router's cache is rendered again, and must find the plan it showed.
      async () => {
        if (plan && hasExam(session.user, 'dtz-b1')) planDiffers = !(await keepSealedPlan(session, plan, now))
      },
      () => handInOverdue(session.user, now),
      async () => snapshot && (await getLearnerState()),
    ])
    if (planDiffers) return privateJson({ planDiffers }, allDone ? 200 : 500)
    return allDone ? new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 204 }) : privateJson(null, 500)
  } catch (error) {
    console.error(`What a page showed could not be stored (${kindOf(error)}).`)
    return privateJson(null, 500)
  }
}
