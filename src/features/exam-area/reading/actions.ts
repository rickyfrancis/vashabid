'use server'

import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { kindOf } from '@/lib/error-kind'
import { readingServiceFor } from './service'
import { examPath } from '@/features/exams/paths'

/** Begins a task, or goes on with its open attempt. The task is only shown there. */
export async function beginReading(task: number, mode: string, locale: string): Promise<{ kind: 'failed' }> {
  const { user } = await requireExam('dtz-b1')
  let attempt: null | number
  try {
    attempt = await readingServiceFor(user).items.begin(task, mode, new Date())
  } catch (error) {
    console.error(`A reading task could not begin (${kindOf(error)}).`)
    return { kind: 'failed' }
  }
  if (attempt === null) notFound()
  return redirect({ href: examPath('dtz-b1', 'practise', 'reading', 'attempt', attempt), locale: isLocale(locale) ? locale : defaultLocale })
}
