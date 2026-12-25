'use server'

import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { kindOf } from '@/lib/error-kind'
import { listeningServiceFor } from './service'
import { examPath } from '@/features/exams/paths'

/** Begins a listening task, or goes on with its open attempt. The task is only shown there. */
export async function beginListening(task: number, mode: string, locale: string): Promise<{ kind: 'failed' }> {
  const { user } = await requireExam('dtz-b1')
  let attempt: null | number
  try {
    attempt = await listeningServiceFor(user).items.begin(task, mode, new Date())
  } catch (error) {
    console.error(`A listening task could not begin (${kindOf(error)}).`)
    return { kind: 'failed' }
  }
  if (attempt === null) notFound()
  return redirect({ href: examPath('dtz-b1', 'practise', 'listening', 'attempt', attempt), locale: isLocale(locale) ? locale : defaultLocale })
}
