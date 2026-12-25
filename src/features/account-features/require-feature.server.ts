import 'server-only'

import { notFound } from 'next/navigation'

import { getSession } from '@/features/auth/session.server'
import type { Session } from '@/features/auth/types'
import type { ExamKey } from '@/features/exams/registry'
import { hasExam, hasFeature, type AccountFeature } from './features'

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

/** The same as `requireFeature` for an exam (#213): every page and server action of an exam calls this before anything else. */
export async function requireExam(exam: ExamKey): Promise<Session> {
  const session = await getSession()
  if (!session || !hasExam(session.user, exam)) notFound()
  return session
}

/** The same as `featureSession` for a route of an exam. */
export async function examSession(
  exam: ExamKey,
): Promise<{ refused: 'signed-out' | 'switched-off'; session: null } | { refused: null; session: Session }> {
  const session = await getSession()
  if (!session) return { refused: 'signed-out', session: null }
  return hasExam(session.user, exam) ? { refused: null, session } : { refused: 'switched-off', session: null }
}
