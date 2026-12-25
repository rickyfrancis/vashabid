import 'server-only'

import type { User } from '@payload-types'

import { hasExam } from '@/features/account-features/features'
import type { Locale } from '@/features/i18n/types'
import { findExamFocus } from './focus.server'

/** Where somebody arrives after signing in who was on the way to no other page (#136). */
export async function landingPage(
  user: (Partial<Pick<User, 'accountStatus' | 'features'>> & { id: number | string }) | undefined,
  locale: Locale,
): Promise<string> {
  const toExam = user && hasExam(user, 'dtz-b1') && (await findExamFocus(user.id))
  return toExam ? `/${locale}/exam` : `/${locale}`
}
