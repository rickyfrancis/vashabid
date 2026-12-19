'use server'

import { revalidatePath } from 'next/cache'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { PayloadDayPhrases } from './phrases-repository'

/** Keeps the phrases chosen for the exam day (#161); false for what is no choice. */
export async function saveDayPhrases(ids: unknown): Promise<boolean> {
  const session = await requireFeature('exam')
  const saved = await new PayloadDayPhrases(session.user).choose(ids)
  if (saved) revalidatePath('/(frontend)/[locale]/exam/day', 'page')
  return saved
}
