'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/features/auth/session.server'
import { actingUser, findPublishedWordId, learningEngineFor } from './learner-state.server'
import type { VocabularyFormState } from './vocabulary-form-state'
import { VocabularyService } from './vocabulary-service'

/**
 * "Add to my vocabulary" (`known=false`) and "I know this word"
 * (`known=true`) on a word page. The learner comes from the session, never
 * the form; adding is idempotent.
 */
export async function addToVocabulary(
  _previousState: VocabularyFormState,
  formData: FormData,
): Promise<VocabularyFormState> {
  const slug = formData.get('slug')
  if (typeof slug !== 'string' || slug === '') return { status: 'error' }

  const session = await getSession()
  const user = session ? actingUser(session) : null
  let result: VocabularyFormState
  try {
    result = await new VocabularyService(
      (actor) => learningEngineFor(actor),
      findPublishedWordId,
    ).addFromPage({ known: formData.get('known') === 'true', slug }, user)
  } catch {
    return { status: 'error' }
  }

  if (result.status === 'known' || result.status === 'learning') {
    // Batch progress and the current batch changed: the batch list and every
    // batch page, in every locale (this also drops the browser's cached copies,
    // so Back shows the new progress).
    revalidatePath('/(frontend)/[locale]/batches', 'layout')
    // The word page's review status (#226) comes from the server, unlike the status the form keeps.
    revalidatePath('/(frontend)/[locale]/words/[slug]', 'page')
  }
  return result
}
