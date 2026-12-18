'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'

import { getSession } from '@/features/auth/session.server'
import { writeLearningSetupCookie } from './learning-setup.server'
import { learningSetupFromForm } from './options'
import { hasFeature } from '@/features/account-features/features'
import { examCardOptionsFromForm, formCardOptionsFromForm, reviewCardOptionsFromForm } from './review-card-options'
import { LearningOptionsService } from './service'
import type { LearningOptionsFormState } from './types'

/**
 * Saves the settings page: on the learner's profile when there is one, and in
 * the visitor cookie always, so the choice survives a sign-out and works
 * without an account.
 */
export async function saveLearningOptions(
  _previousState: LearningOptionsFormState,
  formData: FormData,
): Promise<LearningOptionsFormState> {
  const session = await getSession()
  const setup = learningSetupFromForm(formData)
  const limit = formData.get('dailyNewWordLimit')
  // A learner's review card options (#88, #93); an invalid daily limit fails the save.
  const reviewCards = session ? reviewCardOptionsFromForm(formData) : undefined
  const formCards = session ? formCardOptionsFromForm(formData) : undefined
  // Phrase cards (#147): their fields are there only for an account with the exam area and a learner profile; what is
  // sent is checked.
  const sendsExamCards = Boolean(session && hasFeature(session.user, 'exam') && formData.has('dailyNewPhraseCardLimit'))
  const examCards = sendsExamCards ? examCardOptionsFromForm(formData) : undefined
  if (session && !(reviewCards && formCards)) return { status: 'invalid' }
  if (sendsExamCards && !examCards) return { status: 'invalid' }
  const result = await new LearningOptionsService().save(
    setup && typeof limit === 'string' && session
      ? {
          ...setup,
          dailyNewWordLimit: /^\d+$/.test(limit) ? Number(limit) : limit,
          genderImages: formData.get('genderImages') === 'on',
          reviewCards: { ...reviewCards, ...formCards },
          ...(examCards ? { examCards } : {}),
        }
      : setup,
    session
      ? {
          headers: await headers(),
          user: { ...session.user, collection: 'users' },
          userId: session.user.id,
        }
      : null,
  )

  if (result.kind === 'invalid') return { status: 'invalid' }

  await writeLearningSetupCookie(result.setup)
  // Every page reads the options through the cached session and cookie.
  revalidatePath('/', 'layout')

  return { setup: result.setup, status: 'saved' }
}
