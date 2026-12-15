import type { AuthErrorMessageKey } from '@/features/auth/validation'

export type ForgotPasswordFormState = { email: string; status: 'invalid' | 'sent' } | { status: 'idle' }

export type NewPasswordFormState =
  | { error: AuthErrorMessageKey; status: 'invalid' }
  | { status: 'dead-link' | 'failed' | 'idle' }

export interface ConfirmAddressFormState {
  status: 'dead-link' | 'failed' | 'idle'
}

export interface ReminderState {
  status: 'idle' | 'sent'
}
