'use server'

import { revalidatePath } from 'next/cache'

import { hasExam } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { isStartPage } from './start-page'

/** Keeps where the signed-in learner starts (#213). An exam the account may not use is refused. */
export async function saveStartPage(chosen: string): Promise<boolean> {
  const session = await getSession()
  if (!session || !isStartPage(chosen)) return false
  if (chosen !== 'home' && !hasExam(session.user, chosen)) return false
  try {
    const payload = await getPayloadClient()
    await payload.update({ collection: 'users', data: { startPage: chosen }, id: session.user.id, overrideAccess: false, user: { ...session.user, collection: 'users' } as never })
  } catch (error) {
    console.error(`The start page could not be saved (${kindOf(error)}).`)
    return false
  }
  // The logo and the home links of every page follow it.
  revalidatePath('/', 'layout')
  return true
}
