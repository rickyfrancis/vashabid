'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { after } from 'next/server'

import { clearAuthCookie } from '@/features/auth/cookies.server'
import { AuthService } from '@/features/auth/service'
import { getSession } from '@/features/auth/session.server'
import { parseEmail } from '@/features/auth/validation'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { kindOf } from '@/lib/error-kind'
import { resolveClientKey } from '@/lib/rate-limit'
import { AccountLinkService, type AcceptInvitationResult, type ConfirmAddressResult, type ResetPasswordResult } from './service'
import type { ConfirmAddressFormState, ForgotPasswordFormState, NewPasswordFormState, ReminderState } from './types'

function text(formData: FormData, field: string): string {
  const value = formData.get(field)
  return typeof value === 'string' ? value : ''
}

function localeOf(formData: FormData) {
  const value = text(formData, 'locale')
  return isLocale(value) ? value : defaultLocale
}

/**
 * Asks for a link to set a new password. Nobody has looked for an account when the answer goes out, so neither the
 * answer nor its time says whether there is one.
 */
export async function requestPasswordReset(_previousState: ForgotPasswordFormState, formData: FormData): Promise<ForgotPasswordFormState> {
  if (!parseEmailSettings()) notFound()
  const email = parseEmail(text(formData, 'email'))
  if (!email) return { email: text(formData, 'email'), status: 'invalid' }

  const visitor = resolveClientKey(await headers())
  after(() => new AccountLinkService().requestPasswordReset(email, visitor))
  return { email, status: 'sent' }
}

/** Sets a new password with the token of a link. It ends on an address without the token. */
export async function setNewPassword(_previousState: NewPasswordFormState, formData: FormData): Promise<NewPasswordFormState> {
  const service = new AccountLinkService()
  let result: ResetPasswordResult
  try {
    result = await service.resetPassword(text(formData, 'token'), text(formData, 'password'))
  } catch (error) {
    console.error(`A new password could not be set (${kindOf(error)}).`)
    return { status: 'failed' }
  }
  if (result.kind === 'invalid') return { error: result.error, status: 'invalid' }
  if (result.kind === 'dead-link') return { status: 'dead-link' }

  const { account } = result
  after(() => service.sendPasswordChanged(account))
  return leaveForm(formData, 'reset-password')
}

/** Sets the password of an invited account with the token of its invitation. It ends on an address without the token. */
export async function acceptInvitation(_previousState: NewPasswordFormState, formData: FormData): Promise<NewPasswordFormState> {
  let result: AcceptInvitationResult
  try {
    result = await new AccountLinkService().acceptInvitation(text(formData, 'token'), text(formData, 'password'))
  } catch (error) {
    console.error(`An invitation could not be accepted (${kindOf(error)}).`)
    return { status: 'failed' }
  }
  if (result.kind === 'invalid') return { error: result.error, status: 'invalid' }
  if (result.kind === 'dead-link') return { status: 'dead-link' }
  return leaveForm(formData, 'invitation')
}

async function leaveForm(formData: FormData, page: 'invitation' | 'reset-password'): Promise<never> {
  // Whoever this browser is signed in as, the next person here is the one with the link.
  try {
    await new AuthService().logout(await headers())
  } catch (error) {
    console.error(`A session could not be ended (${kindOf(error)}).`)
  }
  await clearAuthCookie()
  revalidatePath('/', 'layout')
  redirect(`/${localeOf(formData)}/${page}?done=1`)
}

/** Confirms the address of an account with the token of a link. */
export async function confirmAddress(_previousState: ConfirmAddressFormState, formData: FormData): Promise<ConfirmAddressFormState> {
  let result: ConfirmAddressResult
  try {
    result = await new AccountLinkService().confirmAddress(text(formData, 'token'))
  } catch (error) {
    console.error(`An address could not be confirmed (${kindOf(error)}).`)
    return { status: 'failed' }
  }
  if (result.kind === 'dead-link') return { status: 'dead-link' }

  // The reminder is part of the layout.
  revalidatePath('/', 'layout')
  redirect(`/${localeOf(formData)}/confirm-address?done=1`)
}

/** Sends the signed-in learner a new link to confirm their address. Over a limit the answer is the same. */
export async function sendConfirmationAgain(): Promise<ReminderState> {
  if (!parseEmailSettings()) notFound()
  const session = await getSession()

  if (session) {
    const visitor = resolveClientKey(await headers())
    after(() => new AccountLinkService().requestConfirmation(session.user.email, visitor))
  }
  return { status: 'sent' }
}
