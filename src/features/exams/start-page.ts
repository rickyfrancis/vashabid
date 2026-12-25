import type { User } from '@payload-types'

import { examsOf, hasExam } from '@/features/account-features/features'
import type { Locale } from '@/features/i18n/types'
import { examKeys, exams, isExamKey, type ExamKey } from './registry'

/** Where an account starts (#213): the regular home, or the home of an exam. Stored: never rename `home`. */
export const startPages = ['home', ...examKeys] as const
export type StartPage = 'home' | ExamKey

export function isStartPage(value: unknown): value is StartPage {
  return typeof value === 'string' && (startPages as readonly string[]).includes(value)
}

type StartUser = null | Partial<Pick<User, 'accountStatus' | 'exams' | 'startPage'>> | undefined

/** The start page that counts: the chosen one, unless the account may not use its exam (any more). */
export function startPageOf(user: StartUser): StartPage {
  const chosen = user?.startPage
  return isExamKey(chosen) && hasExam(user, chosen) ? chosen : 'home'
}

/** The address of the start page, without the locale: where the logo leads. */
export function startPageHref(user: StartUser): string {
  const chosen = startPageOf(user)
  return chosen === 'home' ? '/' : exams[chosen].home
}

/** Where somebody arrives after signing in who was on the way to no other page. */
export function landingPage(user: StartUser, locale: Locale): string {
  const href = startPageHref(user)
  return href === '/' ? `/${locale}` : `/${locale}${href}`
}

/** What the choice of a start page shows: the one that counts and the exams to choose from. */
export const startChoiceOf = (user: StartUser): { chosen: StartPage; granted: ExamKey[] } => ({ chosen: startPageOf(user), granted: examsOf(user) })
