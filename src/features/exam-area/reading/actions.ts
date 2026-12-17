'use server'

import { revalidatePath } from 'next/cache'
import { notFound } from 'next/navigation'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { redirect } from '@/features/i18n/navigation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import type { SavedAnswers } from '../item-tasks/types'
import { readingServiceFor } from './service'
import type { TappedWord } from './types'

/** Begins a task, or goes on with its open attempt. The task is only shown there. */
export async function beginReading(task: number, mode: string, locale: string): Promise<void> {
  const { user } = await requireFeature('exam')
  const attempt = await readingServiceFor(user).items.begin(task, mode, new Date())
  if (attempt === null) notFound()
  redirect({ href: `/exam/practise/reading/attempt/${attempt}`, locale: isLocale(locale) ? locale : defaultLocale })
}

/** Keeps answers as they are given; with none it tells what is kept and how much time is left. */
export async function saveReadingAnswers(attempt: number, answers: Record<string, null | string>): Promise<SavedAnswers> {
  const { user } = await requireFeature('exam')
  return readingServiceFor(user).items.save(attempt, answers, new Date())
}

/** Hands in. The page comes again with the answer, now with what was right. */
export async function finishReading(attempt: number, answers: Record<string, null | string>): Promise<boolean> {
  const { user } = await requireFeature('exam')
  const finished = await readingServiceFor(user).items.finish(attempt, answers, new Date())
  revalidatePath('/[locale]/exam/practise/reading/attempt/[attempt]', 'page')
  return finished
}

export async function wordMeaning(slug: string): Promise<null | TappedWord> {
  const { user } = await requireFeature('exam')
  return readingServiceFor(user).wordMeaning(slug)
}
