'use server'

import { revalidatePath } from 'next/cache'

import { retiredWordsForSession } from './retired-words.server'
import type { RetiredWordResult } from './retired-words-service'

type ActionResult = RetiredWordResult | { status: 'visitor' }

async function act(
  input: unknown,
  run: (
    service: NonNullable<Awaited<ReturnType<typeof retiredWordsForSession>>>['service'],
    learner: { id: number | string },
  ) => Promise<RetiredWordResult>,
): Promise<ActionResult> {
  try {
    const retired = await retiredWordsForSession()
    if (!retired) return { status: 'visitor' }

    const result = await run(retired.service, retired.learner)
    if (result.status === 'removed' || result.status === 'moved') {
      // The review's notice and preview changed; a move also put the
      // successor into the vocabulary, so batch progress may have changed.
      revalidatePath('/(frontend)/[locale]/review', 'page')
      revalidatePath('/(frontend)/[locale]/batches', 'layout')
    }
    return result
  } catch {
    return { status: 'error' }
  }
}

/**
 * Removes one of the signed-in learner's retired words (`{ wordId }`): it
 * leaves the vocabulary; its cards and review log stay. The learner comes
 * from the session, never the request; a second submit changes nothing.
 */
export async function removeRetiredWord(input: unknown): Promise<ActionResult> {
  return act(input, (service, learner) => service.remove(learner, input))
}

/**
 * Moves one of the signed-in learner's retired words (`{ wordId }`) to its
 * successor, which is told again on the server. Idempotent like the removal.
 */
export async function moveRetiredWord(input: unknown): Promise<ActionResult> {
  return act(input, (service, learner) => service.move(learner, input))
}
