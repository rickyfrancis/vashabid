import 'server-only'

import { notFound } from 'next/navigation'

import { requireExam } from '@/features/account-features/require-feature.server'
import type { Session } from '@/features/auth/types'

/** Who may prepare tests (#261): an admin with the exam. For everybody else there is no such page. */
export async function requirePreparer(): Promise<Session> {
  const session = await requireExam('dtz-b1')
  if (session.user.role !== 'admin') notFound()
  return session
}
