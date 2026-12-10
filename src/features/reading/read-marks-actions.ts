'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import type { ReadMarkFormState } from './read-mark-form-state'
import { readMarkService } from './read-marks.server'

/**
 * "Read" on a reading sentence: marks it read (`read=true`) or unread
 * (`read=false`) for the signed-in learner, from the session, never the form.
 * A learner whose session ended is a visitor and is asked to sign in.
 */
export async function setSentenceRead(_previousState: ReadMarkFormState, formData: FormData): Promise<ReadMarkFormState> {
  const sentence = formData.get('sentence')
  if (typeof sentence !== 'string' || !/^\d+$/.test(sentence)) return { status: 'error' }

  const session = await getSession()
  let status: ReadMarkFormState['status']
  try {
    status = await readMarkService().setRead(
      { read: formData.get('read') === 'true', sentenceId: Number(sentence) },
      session ? actingUser(session) : null,
    )
  } catch {
    return { status: 'error' }
  }
  // Every batch's reading page, in every locale: the order and count change.
  if (status === 'read' || status === 'unread') revalidatePath('/(frontend)/[locale]/batches/[batch]/reading', 'page')
  return { status }
}
