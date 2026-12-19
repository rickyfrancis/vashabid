import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import { reviewForSession } from '@/features/learning/review.server'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { kindOf } from '@/lib/error-kind'
import { PayloadHomeFigures } from './home-figures'
import { homeCardTypes, personalHome, type PersonalHome } from './personal-home'

/** The streak is read this far back: a longer one shows as this long. */
const windowDays = 400

/** The signed-in account's personal Home; null for a visitor. Figures that cannot be read leave the page standing. */
export async function personalHomeForSession(): Promise<{ home: PersonalHome; name: string } | null> {
  const session = await getSession()
  if (!session) return null
  const exam = hasFeature(session.user, 'exam')
  const now = new Date()
  const home = async () => {
    const review = await reviewForSession()
    if (!review) return personalHome({ due: null, exam, now, reviewDays: [] })
    const figures = new PayloadHomeFigures(actingUser(session))
    const [due, reviewDays] = await Promise.all([
      figures.dueCards(review.learner.id, now, homeCardTypes(review.learner.review ?? defaultReviewCardOptions)),
      figures.reviewDays(review.learner.id, new Date(now.getTime() - windowDays * 86_400_000)),
    ])
    return personalHome({ due, exam, now, reviewDays })
  }
  return {
    home: await home().catch((error: unknown) => {
      console.error('The figures of the personal Home could not be read:', kindOf(error))
      return personalHome({ due: null, exam, now, reviewDays: [] })
    }),
    name: session.user.displayName,
  }
}
