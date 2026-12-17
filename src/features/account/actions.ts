'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { clearAuthCookie } from '@/features/auth/cookies.server'
import { getSession } from '@/features/auth/session.server'
import { defaultLocale, isLocale } from '@/features/i18n/types'
import { isMembersOnly } from '@/lib/private-installation'
import { AccountService, type DeleteAccountResult } from './service'
import type { DeleteAccountFormState } from './types'

/**
 * Deletes the signed-in user's own account. Whose account it is comes from the
 * session alone; the form says only the password and that they mean it.
 */
export async function deleteAccount(
  _previousState: DeleteAccountFormState,
  formData: FormData,
): Promise<DeleteAccountFormState> {
  const submittedLocale = formData.get('locale')
  const locale = typeof submittedLocale === 'string' && isLocale(submittedLocale) ? submittedLocale : defaultLocale
  const password = formData.get('password')

  const session = await getSession()
  if (!session) redirect(`/${locale}/login`)
  if (formData.get('confirm') !== 'on') return { status: 'unconfirmed' }

  let result: DeleteAccountResult
  try {
    result = await new AccountService().deleteOwnAccount(
      session.user,
      typeof password === 'string' ? password : '',
      await headers(),
    )
  } catch (error) {
    console.error('Could not delete an account', error)
    return { status: 'failed' }
  }
  if (result.kind !== 'deleted') return { status: result.kind }

  await clearAuthCookie()
  // The home page is closed to them now on a site for members only.
  redirect(`/${locale}${isMembersOnly() ? '/login' : ''}?account=deleted`)
}
