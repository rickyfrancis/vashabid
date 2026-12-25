'use server'

import { revalidatePath } from 'next/cache'

import { requireExam } from '@/features/account-features/require-feature.server'
import { PayloadDayPhrases } from './phrases-repository'
import { examAppPath } from '@/features/exams/paths'

/** Keeps the phrases chosen for the exam day (#161); false for what is no choice. */
export async function saveDayPhrases(ids: unknown): Promise<boolean> {
  const session = await requireExam('dtz-b1')
  const saved = await new PayloadDayPhrases(session.user).choose(ids)
  if (saved) revalidatePath(examAppPath('dtz-b1', 'day'), 'page')
  return saved
}
