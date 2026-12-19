import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { BackToExam } from './back-to-exam'
import { originOf } from './origin'

/**
 * The way back to the exam overview on a page that the exam plan opened (#170): for an account with the exam feature and
 * a `from` that is on the list of origins. For anybody else, and for any other value, nothing.
 */
export async function BackToExamFrom({ from }: { from: unknown }) {
  if (originOf(from) !== 'exam') return null
  const session = await getSession()
  return hasFeature(session?.user, 'exam') ? <BackToExam /> : null
}
