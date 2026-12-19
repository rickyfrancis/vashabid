'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { parseExamProfile, type ExamProfileErrors } from './profile-input'
import { todayServiceFor } from './today.server'

export type ExamProfileFormState =
  | { errors: ExamProfileErrors; status: 'invalid'; values: { examDate: string; focus: boolean; minutesPerDay: string } }
  | { status: 'idle' | 'saved' }

const showAgain = () => revalidatePath('/(frontend)/[locale]/exam/(overview)', 'page')

export async function saveExamProfile(_previous: ExamProfileFormState, form: FormData): Promise<ExamProfileFormState> {
  const session = await requireFeature('exam')
  const parsed = parseExamProfile(form)
  if ('errors' in parsed) {
    const values = { examDate: String(form.get('examDate') ?? ''), focus: form.get('focus') !== null, minutesPerDay: String(form.get('minutesPerDay') ?? '') }
    return { errors: parsed.errors, status: 'invalid', values }
  }
  await todayServiceFor(session).saveProfile(parsed.profile)
  showAgain()
  return { status: 'saved' }
}

/** The browser names the day its page shows, so a page left open since yesterday changes nothing of today. */
export async function tickPlanEntry(day: string, kind: string, ticked: boolean): Promise<void> {
  const session = await requireFeature('exam')
  await todayServiceFor(session).tick(day, kind, ticked === true)
  showAgain()
}

export async function setShortDay(day: string, shortDay: boolean): Promise<void> {
  const session = await requireFeature('exam')
  await todayServiceFor(session).setShortDay(day, shortDay === true)
  showAgain()
}

/** Skips the mock exam suggested today (#161): the server knows which day that is. */
export async function skipMockExam(): Promise<void> {
  const session = await requireFeature('exam')
  await todayServiceFor(session).skipMock(new Date())
  showAgain()
}

/** Switches the weekly email (#161) on or off. */
export async function setWeeklyEmail(on: boolean): Promise<void> {
  const session = await requireFeature('exam')
  await todayServiceFor(session).setWeeklyEmail(on === true, new Date())
  showAgain()
}
