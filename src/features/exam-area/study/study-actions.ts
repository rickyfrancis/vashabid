'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import type { PractisePhraseOutcome } from './practise-phrase'
import type { SetStudiedOutcome } from './marks'
import { practisePhraseService, studyMarkService, studyReader } from './study.server'

/** Marks a study letter studied or not, for the signed-in learner with the exam feature, from the session. */
export async function setStudied(key: string, studied: boolean): Promise<SetStudiedOutcome> {
  await requireFeature('exam')
  if (typeof key !== 'string' || key.length > 100) return 'error'
  try {
    const outcome = await studyMarkService().setStudied({ key, studied: studied === true }, await studyReader())
    if (outcome === 'studied' || outcome === 'unstudied') {
      revalidatePath('/(frontend)/[locale]/exam/practise/writing/study', 'layout')
      revalidatePath('/(frontend)/[locale]/exam/practise/(overview)', 'page')
    }
    return outcome
  } catch (error) {
    console.error('Study mark failed:', kindOf(error))
    return 'error'
  }
}

/** "Practise this phrase": the phrase's card is due in today's review. */
export async function practisePhrase(german: string): Promise<PractisePhraseOutcome> {
  await requireFeature('exam')
  if (typeof german !== 'string' || german.length > 300) return 'error'
  try {
    return await (await practisePhraseService()).practise(german, await studyReader(), new Date())
  } catch (error) {
    console.error('Practise phrase failed:', kindOf(error))
    return 'error'
  }
}
