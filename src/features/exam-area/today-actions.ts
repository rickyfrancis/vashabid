'use server'

import { revalidatePath } from 'next/cache'

import { requireExam } from '@/features/account-features/require-feature.server'
import { parseExamProfile, type ExamProfileErrors } from './profile-input'
import { todayServiceFor } from './today.server'
import { examAppPath, examsHubAppPath } from '@/features/exams/paths'

export type ExamProfileFormState =
  | { errors: ExamProfileErrors; status: 'invalid'; values: { examDate: string; minutesPerDay: string } }
  | { status: 'idle' | 'saved' }

// The hub lists the exam date too (#215).
const showAgain = () => {
  revalidatePath(examAppPath('dtz-b1', '(overview)'), 'page')
  revalidatePath(examsHubAppPath, 'layout')
}

export async function saveExamProfile(_previous: ExamProfileFormState, form: FormData): Promise<ExamProfileFormState> {
  const session = await requireExam('dtz-b1')
  const parsed = parseExamProfile(form)
  if ('errors' in parsed) {
    const values = { examDate: String(form.get('examDate') ?? ''), minutesPerDay: String(form.get('minutesPerDay') ?? '') }
    return { errors: parsed.errors, status: 'invalid', values }
  }
  await todayServiceFor(session).saveProfile(parsed.profile)
  showAgain()
  return { status: 'saved' }
}

/** The browser names the day its page shows, so a page left open since yesterday changes nothing of today. */
export async function tickPlanEntry(day: string, kind: string, ticked: boolean): Promise<void> {
  const session = await requireExam('dtz-b1')
  await todayServiceFor(session).tick(day, kind, ticked === true)
  showAgain()
}

export async function setShortDay(day: string, shortDay: boolean): Promise<void> {
  const session = await requireExam('dtz-b1')
  await todayServiceFor(session).setShortDay(day, shortDay === true)
  showAgain()
}

/** Skips the mock exam suggested today (#161): the server knows which day that is. */
export async function skipMockExam(): Promise<void> {
  const session = await requireExam('dtz-b1')
  await todayServiceFor(session).skipMock(new Date())
  showAgain()
}

/** Switches the weekly email (#161) on or off. */
export async function setWeeklyEmail(on: boolean): Promise<void> {
  const session = await requireExam('dtz-b1')
  await todayServiceFor(session).setWeeklyEmail(on === true, new Date())
  showAgain()
}
