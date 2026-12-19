'use server'

import { revalidatePath } from 'next/cache'

import { tickFinished } from '@/features/exam-area/auto-tick.server'
import { getSession } from '@/features/auth/session.server'
import { grammarProgressService } from './grammar-path.server'
import type { GrammarDoneFormState } from './grammar-done-form-state'
import type { RecordResultOutcome, ReportedResult } from './grammar-progress-service'
import { actingUser } from './learner-state.server'

/** A topic's mark or progress changed: the grammar list and every topic page, in every locale. */
function revalidateGrammarPages() {
  revalidatePath('/(frontend)/[locale]/grammar', 'layout')
}

/**
 * Keeps the answer the exercise player reports, graded again on the server,
 * for the signed-in learner (from the session, never the request). A
 * visitor's result is not kept.
 */
export async function recordExerciseResult(result: ReportedResult): Promise<RecordResultOutcome> {
  const session = await getSession()
  let outcome: RecordResultOutcome
  try {
    outcome = await grammarProgressService().recordResult(
      { attemptId: result?.attemptId, exerciseId: Number(result?.exerciseId), given: result?.given },
      session ? actingUser(session) : null,
    )
  } catch {
    return 'error'
  }
  if (outcome === 'kept') revalidateGrammarPages()
  return outcome
}

/** "Mark as done" (`done=true`) and "Mark as not done" (`done=false`) on a topic page. */
export async function setGrammarTopicDone(
  _previousState: GrammarDoneFormState,
  formData: FormData,
): Promise<GrammarDoneFormState> {
  const slug = formData.get('slug')
  if (typeof slug !== 'string' || slug === '') return { status: 'error' }

  const session = await getSession()
  let status: GrammarDoneFormState['status']
  try {
    status = await grammarProgressService().setDone(
      { done: formData.get('done') === 'true', slug },
      session ? actingUser(session) : null,
    )
  } catch {
    return { status: 'error' }
  }
  if (status === 'done' || status === 'not-done') revalidateGrammarPages()
  if (status === 'done' && session) await tickFinished(session.user, { href: `/grammar/${slug}`, kind: 'grammar' })
  return { status }
}
