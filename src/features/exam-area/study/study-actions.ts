'use server'

import { revalidatePath } from 'next/cache'

import { examSession, requireExam } from '@/features/account-features/require-feature.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { kindOf } from '@/lib/error-kind'
import type { SetStudiedOutcome } from './marks'
import type { PractisePhraseOutcome } from './practise-phrase'
import { practisePhraseService, studyMarkService } from './study.server'
import { examAppPath } from '@/features/exams/paths'

/** Asked first by both actions: a request after the session ended gets an answer to show, anybody else the not-found page. */
async function sessionOf() {
  const { refused, session } = await examSession('dtz-b1')
  if (refused === 'signed-out') return null
  return session ?? (await requireExam('dtz-b1'))
}

/** Marks a study letter studied or not, for the signed-in learner with the DTZ, from the session. */
export async function setStudied(key: string, studied: boolean): Promise<'signedOut' | SetStudiedOutcome> {
  const session = await sessionOf()
  if (!session) return 'signedOut'
  if (typeof key !== 'string' || key.length > 100) return 'error'
  try {
    const outcome = await studyMarkService().setStudied({ key, studied: studied === true }, actingUser(session))
    if (outcome !== 'error') {
      revalidatePath(examAppPath('dtz-b1', 'practise', 'learning'), 'layout')
      revalidatePath(examAppPath('dtz-b1', 'practise', '(overview)'), 'page')
    }
    return outcome
  } catch (error) {
    console.error('Study mark failed:', kindOf(error))
    return 'error'
  }
}

/** "Practise this phrase": the card of a phrase the letter links is due in today's review. */
export async function practisePhrase(letterKey: string, phraseKey: string): Promise<'signedOut' | PractisePhraseOutcome> {
  const session = await sessionOf()
  if (!session) return 'signedOut'
  if ([letterKey, phraseKey].some((key) => typeof key !== 'string' || key.length > 100)) return 'error'
  try {
    const off = session.profile?.reviewCards?.exam?.purposesOff
    return await (await practisePhraseService()).practise({ letterKey, phraseKey }, actingUser(session), new Date(), off)
  } catch (error) {
    console.error('Practise phrase failed:', kindOf(error))
    return 'error'
  }
}
