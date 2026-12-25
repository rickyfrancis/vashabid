import 'server-only'

import { cookies, headers } from 'next/headers'
import { cache } from 'react'

import type { LearnerProfile } from '@payload-types'
import { isModePreference, isTextSize, isTheme } from '@/features/design/themes'
import { accountFeatures } from '@/features/account-features/features'
import { examKeys } from '@/features/exams/registry'
import { isStartPage } from '@/features/exams/start-page'
import { isLocale } from '@/features/i18n/types'
import { isSupportMode } from '@/features/i18n/support-mode'
import {
  profileDailyNewWordLimit,
  profileLearningSetup,
} from '@/features/learning-options/options'
import { profileExamCardOptions, profileFormCardOptions, profileReviewCardOptions } from '@/features/learning-options/review-card-options'
import { findOneAs, getPayloadClient } from '@/lib/payload'
import { getActivePayloadUser } from '@/lib/payload/access/values'
import { sessionEndsAt } from '@/features/installable-app/account-marker'
import { isDueForRenewal } from './session-keeper'
import type { Session, SessionProfile, SessionUser } from './types'

function toSessionUser(user: Record<string, unknown>): SessionUser | null {
  const active = getActivePayloadUser(user)

  // Everything downstream treats a session as proof of an active account, so a
  // suspended or malformed identity resolves to no session at all rather than
  // to a user the access policies would then refuse.
  if (!active) return null

  const uiLocale = typeof user.uiLocale === 'string' ? user.uiLocale : undefined
  const supportMode =
    typeof user.supportMode === 'string' ? user.supportMode : undefined

  return {
    accountStatus: 'active',
    addressConfirmed: user.addressConfirmed === true,
    displayName:
      typeof user.displayName === 'string' && user.displayName.trim() !== ''
        ? user.displayName
        : String(user.email ?? ''),
    design: {
      mode: isModePreference(user.colorMode) ? user.colorMode : null,
      textSize: isTextSize(user.textSize) ? user.textSize : null,
      theme: isTheme(user.theme) ? user.theme : null,
    },
    email: String(user.email ?? ''),
    exams: examKeys.filter((exam) => Array.isArray(user.exams) && user.exams.includes(exam)),
    features: accountFeatures.filter((feature) => Array.isArray(user.features) && user.features.includes(feature)),
    id: active.id,
    role: active.role,
    startPage: isStartPage(user.startPage) ? user.startPage : 'home',
    supportMode: isSupportMode(supportMode) ? supportMode : 'en',
    uiLocale: isLocale(uiLocale) ? uiLocale : 'en',
  }
}

function toSessionProfile(
  document: LearnerProfile | null,
): SessionProfile | null {
  if (!document) return null

  return {
    dailyNewWordLimit: profileDailyNewWordLimit(document),
    dailyStudyTarget: document.dailyStudyTarget,
    genderImages: document.genderImages !== false,
    germanLevel: document.germanLevel,
    learning: profileLearningSetup(document),
    learningGoal: document.learningGoal,
    // The exam area's cards (#147) count only for an account with its feature: `reviewForSession` and the settings decide.
    reviewCards: { ...profileReviewCardOptions(document), ...profileFormCardOptions(document), exam: profileExamCardOptions(document) },
    onboardingCompletedAt: document.onboardingCompletedAt ?? null,
    practiceStyle: document.practiceStyle,
    primarySupportLanguage: document.primarySupportLanguage,
    secondarySupportLanguage: document.secondarySupportLanguage ?? null,
  }
}

/**
 * Resolves the current session once per request.
 *
 * Wrapped in React `cache()` for the same reason `getWordDetail` is: the layout,
 * the header, and a page all want the signed-in user, and without it each would
 * verify the token and re-read the profile separately.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const payload = await getPayloadClient()
  const requestHeaders = await headers()

  const { user } = await payload.auth({ headers: requestHeaders })

  if (!user) return null

  const sessionUser = toSessionUser(user as unknown as Record<string, unknown>)

  if (!sessionUser) return null

  const profile = (await findOneAs(
    'learner-profiles',
    { user: { equals: sessionUser.id } },
    { user: user as never },
  )) as LearnerProfile | null

  return { profile: toSessionProfile(profile), user: sessionUser }
})

/** When the session of this request ends, in milliseconds; 0 without one. */
export async function sessionEnd(): Promise<number> {
  const payload = await getPayloadClient()
  return sessionEndsAt((await cookies()).get(`${payload.config.cookiePrefix}-token`)?.value)
}

/** Whether the session of this request is a day old, so that its page asks for it to go on (#166). */
export async function isSessionDueForRenewal(): Promise<boolean> {
  const payload = await getPayloadClient()
  return isDueForRenewal((await cookies()).get(`${payload.config.cookiePrefix}-token`)?.value)
}
