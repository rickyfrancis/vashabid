import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { reviewForSession } from '@/features/learning/review.server'
import { PayloadReviewDays } from '@/features/progress/repository'
import { personalHome, type PersonalHome } from './personal-home'

/** The signed-in account's personal Home; null for a visitor. */
export async function personalHomeForSession(): Promise<{ home: PersonalHome; name: string } | null> {
  const session = await getSession()
  if (!session) return null
  const review = await reviewForSession()
  const [preview, reviewDays] = await Promise.all([
    review ? review.service.preview(review.learner) : null,
    new PayloadReviewDays(actingUser(session)).findReviewDays(review?.learner.id ?? actingUser(session).id),
  ])
  return { home: personalHome({ now: new Date(), preview, reviewDays }), name: session.user.displayName }
}
