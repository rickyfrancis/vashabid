'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import type { PlacementQuestion } from '@/features/placement-test/placement-question'
import type { QuickCheckGroup, QuickCheckOutcome } from './types'

export type ExamPathFormState = { status: 'failed' | 'idle' | 'saved' }
export type QuestionsState = { kind: 'error' } | { kind: 'questions'; questions: PlacementQuestion[] }
export type FinishState = { kind: 'done'; outcome: QuickCheckOutcome } | { kind: 'error' | 'invalid' }
export type GroupState = { group: QuickCheckGroup; kind: 'group' } | { kind: 'error' | 'invalid' }

const showAgain = () => revalidatePath('/[locale]/exam/words', 'layout')

/** Loaded on use: the forms that import these actions stay light. */
async function words() {
  const { examWordsFor } = await import('./service.server')
  return examWordsFor(await requireFeature('exam'))
}

/** Turns the exam path on or off (#145): the checkbox of the Words page. */
export async function setExamPath(_previous: ExamPathFormState, form: FormData): Promise<ExamPathFormState> {
  const session = await requireFeature('exam')
  try {
    const { PayloadExamProfiles } = await import('../profile-repository')
    await new PayloadExamProfiles(session.user).setExamPath(form.get('examPath') !== null)
  } catch (error) {
    console.error(`The exam path could not be saved (${kindOf(error)}).`)
    return { status: 'failed' }
  }
  showAgain()
  return { status: 'saved' }
}

/** The meaning questions after a group of the quick check. Nothing is stored. */
export async function quickCheckQuestions(ticked: unknown): Promise<QuestionsState> {
  const exam = await words()
  try {
    const ids = Array.isArray(ticked) ? ticked.filter((id): id is number => Number.isInteger(id) && id > 0) : []
    return { kind: 'questions', questions: await exam.service.questions(ids) }
  } catch (error) {
    console.error(`The questions of a quick check could not be made (${kindOf(error)}).`)
    return { kind: 'error' }
  }
}

/** Ends a group: the ticked words that stay ticked become known words. Sent again after a failure, it adds nothing twice. */
export async function finishQuickCheck(input: unknown): Promise<FinishState> {
  const exam = await words()
  try {
    const outcome = await exam.finish(input)
    if (outcome === 'invalid') return { kind: 'invalid' }
    showAgain()
    return { kind: 'done', outcome }
  } catch (error) {
    console.error(`A quick check could not be ended (${kindOf(error)}).`)
    return { kind: 'error' }
  }
}

/** The next group of the quick check, from where the last one ended. */
export async function nextQuickCheckGroup(from: unknown, after: unknown): Promise<GroupState> {
  const exam = await words()
  try {
    const group = await exam.group(from, after)
    return group ? { group, kind: 'group' } : { kind: 'invalid' }
  } catch (error) {
    console.error(`The next group of a quick check could not be found (${kindOf(error)}).`)
    return { kind: 'error' }
  }
}
