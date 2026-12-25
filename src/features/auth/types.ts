import type { StoredDesignPreferences } from '@/features/design/preferences'
import type { AccountFeature } from '@/features/account-features/features'
import type { ExamKey } from '@/features/exams/registry'
import type { StartPage } from '@/features/exams/start-page'
import type { SupportMode } from '@/features/i18n/support-mode'
import type { Locale } from '@/features/i18n/types'
import type { UserRole } from '@/lib/payload/access'
import type { LearningSetup } from '@/features/learning-options/options'
import type { ReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { AuthFieldErrors } from './validation'
import type {
  DailyStudyTarget,
  LearningGoal,
  PracticeStyle,
  SupportLanguage,
} from './constants'

/**
 * The signed-in learner as the UI needs them.
 *
 * A view model rather than the Payload document: it carries no password hash,
 * no session array, and no `_sid`, so nothing sensitive can reach client props
 * by being handed the whole user by accident.
 */
export interface SessionUser {
  /**
   * Always `active`: `getSession` resolves to null for anything else. It is
   * carried explicitly because the access policies read it, so a session user
   * handed to a repository satisfies `getActivePayloadUser` as-is.
   */
  accountStatus: 'active'
  /** Whether they have opened a link sent to their address (#107). */
  addressConfirmed: boolean
  displayName: string
  email: string
  /** What an admin switched on for this account (#130); ask `hasFeature`. */
  features: AccountFeature[]
  /** The exams an admin granted this account (#213); ask `hasExam`. */
  exams: ExamKey[]
  /** Where the account starts; ask `startPageOf`, which knows whether it may still use it. */
  startPage: StartPage
  /** What the account stored of theme, mode and text size (#168); absent where a test builds a session by hand. */
  design?: StoredDesignPreferences
  id: number | string
  role: UserRole
  supportMode: SupportMode
  uiLocale: Locale
}

export interface SessionProfile {
  /** New words a day fed into review (default 20). */
  dailyNewWordLimit: number
  dailyStudyTarget: DailyStudyTarget
  /** Whether nouns show their gender image (#86). */
  genderImages: boolean
  germanLevel: string
  /** The learning options and the starting batch. */
  learning: LearningSetup
  /** Shared-sentence and collocation cards (#88). */
  reviewCards: ReviewCardOptions
  learningGoal: LearningGoal
  onboardingCompletedAt: string | null
  practiceStyle: PracticeStyle
  primarySupportLanguage: SupportLanguage
  secondarySupportLanguage: SupportLanguage | null
}

export interface Session {
  /** Null until onboarding has been completed at least once. */
  profile: SessionProfile | null
  user: SessionUser
}

/** The outcome of a signup attempt, in the project's service-union style. */
export type SignupResult =
  | { fieldErrors: AuthFieldErrors; kind: 'invalid' }
  | { kind: 'rate-limited' }
  | { kind: 'success' }

export type LoginResult =
  | { fieldErrors: AuthFieldErrors; kind: 'invalid' }
  | { kind: 'invalid-credentials' }
  | { kind: 'rate-limited' }
  | { kind: 'success' }

export type OnboardingResult =
  | { fieldErrors: AuthFieldErrors; kind: 'invalid' }
  | { kind: 'success' }
  | { kind: 'unauthenticated' }

/** What the signup form carries back between submissions. */
export type SignupFormState =
  | { fieldErrors: AuthFieldErrors; status: 'invalid'; values: SignupFormValues }
  | { status: 'idle' }
  | { status: 'rate-limited'; values: SignupFormValues }

export interface SignupFormValues {
  displayName: string
  email: string
}

export type LoginFormState =
  | { fieldErrors: AuthFieldErrors; status: 'invalid'; values: LoginFormValues }
  | { status: 'idle' }
  | { status: 'invalid-credentials'; values: LoginFormValues }
  | { status: 'rate-limited'; values: LoginFormValues }

export interface LoginFormValues {
  email: string
}

export type OnboardingFormState =
  | { fieldErrors: AuthFieldErrors; status: 'invalid' }
  | { status: 'idle' }
  | { status: 'unauthenticated' }

export type { AuthFieldErrors }
