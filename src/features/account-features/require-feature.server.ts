import 'server-only'

import { notFound } from 'next/navigation'

import { getSession } from '@/features/auth/session.server'
import type { Session } from '@/features/auth/types'
import { hasFeature, type AccountFeature } from './features'

/**
 * The session of an account with this feature. Anybody else gets the site's normal not-found page: every page and
 * server action of a feature calls this before anything else.
 */
export async function requireFeature(feature: AccountFeature): Promise<Session> {
  const session = await getSession()
  if (!session || !hasFeature(session.user, feature)) notFound()
  return session
}
