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

/**
 * The same question for a route that a page asks while it holds something. Instead of a page, whoever may not be here
 * gets to know why, which says nothing but what is true of their own session.
 */
export async function featureSession(
  feature: AccountFeature,
): Promise<{ refused: 'signed-out' | 'switched-off'; session: null } | { refused: null; session: Session }> {
  const session = await getSession()
  if (!session) return { refused: 'signed-out', session: null }
  return hasFeature(session.user, feature) ? { refused: null, session } : { refused: 'switched-off', session: null }
}
