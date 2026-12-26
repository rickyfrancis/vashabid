'use server'

import { revalidatePath } from 'next/cache'

import { requireExam } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { kindOf } from '@/lib/error-kind'
import { keptFrom } from '../origin'
import { lidServiceFor } from './service'
import { examPath, examsHubAppPath } from '@/features/exams/paths'

/** With a refusal, what was sent, for the form to show again. */
export type LidSettingsState = { status: 'idle' | 'saved' } | { status: 'invalid'; values: { date: string; state: string } }

/** The date of the test "Leben in Deutschland" and the learner's federal state (#152); either may be left empty. */
export async function saveLidSettings(_previous: LidSettingsState, form: FormData): Promise<LidSettingsState> {
  const { user } = await requireExam('lid')
  const text = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' && value !== '' ? value : null
  }
  const [date, state] = [text('lidDate'), text('lidState')]
  if (!(await lidServiceFor(user).saveSettings({ date, state }))) return { status: 'invalid', values: { date: date ?? '', state: state ?? '' } }
  revalidatePath(examsHubAppPath, 'layout')
  return { status: 'saved' }
}

/** Begins a test as the real one, or goes on with the open one. Without a state there is none. */
export async function beginLidTest(locale: string, from: unknown): Promise<{ kind: 'failed' | 'no-questions' | 'no-state' }> {
  const { user } = await requireExam('lid')
  let test: Awaited<ReturnType<ReturnType<typeof lidServiceFor>['beginTest']>>
  try {
    test = await lidServiceFor(user).beginTest(new Date(), Math.random)
  } catch (error) {
    console.error(`A test "Leben in Deutschland" could not begin (${kindOf(error)}).`)
    return { kind: 'failed' }
  }
  if (typeof test !== 'number') return { kind: test }
  return redirect({ href: keptFrom(examPath('lid', 'test', test), from), locale: isLocale(locale) ? locale : defaultLocale })
}
