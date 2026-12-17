import type { AuthErrorMessageKey } from '@/features/auth/validation'

export type ForgotPasswordFormState = { email: string; status: 'invalid' | 'sent' } | { status: 'idle' }

export type NewPasswordFormState =
  | { error: AuthErrorMessageKey; status: 'invalid' }
  | { status: 'dead-link' | 'failed' | 'idle' }

/** What came of an invitation an admin sends again. `not-open`: the account is in use, suspended or gone. */
export type InvitationStatus = 'failed' | 'no-email' | 'not-open' | 'sent'

export interface ConfirmAddressFormState {
  status: 'dead-link' | 'failed' | 'idle'
}

export interface ReminderState {
  status: 'idle' | 'sent'
}
