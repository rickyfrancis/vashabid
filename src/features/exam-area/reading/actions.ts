'use server'

import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { readingServiceFor } from './service'

/** Begins a task, or goes on with its open attempt. The task is only shown there. */
export async function beginReading(task: number, mode: string, locale: string): Promise<void> {
  const { user } = await requireFeature('exam')
  const attempt = await readingServiceFor(user).items.begin(task, mode, new Date())
  if (attempt === null) notFound()
  redirect({ href: `/exam/practise/reading/attempt/${attempt}`, locale: isLocale(locale) ? locale : defaultLocale })
}
