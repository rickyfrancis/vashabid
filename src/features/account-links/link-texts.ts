import { RETURN_PARAMETER } from '@/lib/private-installation/return-address'
import type { Locale } from '@/features/i18n/types'

/** What a link that may not work says, and where it leads for another one; both designs show these. */
export const deadLinkTexts = {
  'confirm-address': { help: 'confirmDeadHelp', href: '/login', label: 'signIn', why: 'confirmDead' },
  invitation: { help: 'inviteDeadHelp', href: '/login', label: 'signIn', why: 'inviteDead' },
  'reset-password': { help: null, href: '/forgot-password', label: 'askAgain', why: 'resetDead' },
} as const

/** What a page says once its link has done its work, and where it leads. */
export const donePages = {
  'confirm-address': { after: () => '/', afterLabel: 'continue', key: 'confirm', testId: 'confirm-address-done' },
  // What a person says about their learning after signing up, an invited one says after their first sign-in.
  invitation: {
    after: (locale: Locale) => `/login?${RETURN_PARAMETER}=${encodeURIComponent(`/${locale}/onboarding`)}`,
    afterLabel: 'signIn',
    key: 'invite',
    testId: 'invitation-done',
  },
  'reset-password': { after: () => '/login', afterLabel: 'signIn', key: 'reset', testId: 'new-password-done' },
} as const
