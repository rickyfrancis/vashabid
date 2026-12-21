'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { kindOf } from '@/lib/error-kind'
import type { SetStudiedOutcome } from './marks'
import type { PractisePhraseOutcome } from './practise-phrase'
import { practisePhraseService, studyMarkService } from './study.server'

/** Marks a study letter studied or not, for the signed-in learner with the exam feature, from the session. */
export async function setStudied(key: string, studied: boolean): Promise<SetStudiedOutcome> {
  const session = await requireFeature('exam')
  if (typeof key !== 'string' || key.length > 100) return 'error'
  try {
    const outcome = await studyMarkService().setStudied({ key, studied: studied === true }, actingUser(session))
    if (outcome !== 'error') {
      revalidatePath('/(frontend)/[locale]/exam/practise/writing/study', 'layout')
      revalidatePath('/(frontend)/[locale]/exam/practise/(overview)', 'page')
    }
    return outcome
  } catch (error) {
    console.error('Study mark failed:', kindOf(error))
    return 'error'
  }
}

/** "Practise this phrase": the card of a phrase the letter links is due in today's review. */
export async function practisePhrase(letterKey: string, phraseKey: string): Promise<PractisePhraseOutcome> {
  const session = await requireFeature('exam')
  if ([letterKey, phraseKey].some((key) => typeof key !== 'string' || key.length > 100)) return 'error'
  try {
    const off = session.profile?.reviewCards?.exam?.purposesOff
    return await (await practisePhraseService()).practise({ letterKey, phraseKey }, actingUser(session), new Date(), off)
  } catch (error) {
    console.error('Practise phrase failed:', kindOf(error))
    return 'error'
  }
}
