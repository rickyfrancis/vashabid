import type { User } from '@payload-types'

import { examKeys, type ExamKey } from '@/features/exams/registry'

/** Parts of the site that an admin switches on for one account (#130). Off for everybody until then, admins too. */
export const accountFeatures = ['exam', 'ai'] as const
export type AccountFeature = (typeof accountFeatures)[number]

/**
 * Whether an account has a feature. Ask with the user of `getSession()`, `payload.auth()` or `req.user`: they are read
 * from the database on every request, so a change counts from the next one.
 */
export function hasFeature(
  user: null | Partial<Pick<User, 'accountStatus' | 'features'>> | undefined,
  feature: AccountFeature,
): boolean {
  return user?.accountStatus === 'active' && user.features?.includes(feature) === true
}

type ExamUser = null | Partial<Pick<User, 'accountStatus' | 'exams'>> | undefined

/** The exams an account may use (#213), in the order of the registry: those an admin granted, and none before that. */
export function examsOf(user: ExamUser): ExamKey[] {
  if (user?.accountStatus !== 'active') return []
  return examKeys.filter((key) => user.exams?.includes(key) === true)
}

/** Whether an account may use an exam. Asked of the same users as `hasFeature`. */
export const hasExam = (user: ExamUser, exam: ExamKey): boolean => examsOf(user).includes(exam)
