'use server'

import { getSession } from '@/features/auth/session.server'
import { ai } from '@/lib/ai'

/** The signed-in account no longer agrees that its texts go to a provider of AI. `failed`: it still does. */
export async function withdrawAiConsent(): Promise<{ kind: 'failed' | 'withdrawn' }> {
  const session = await getSession()
  return session ? ai().withdrawConsent(session.user) : { kind: 'failed' }
}
