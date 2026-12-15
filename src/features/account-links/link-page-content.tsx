import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { buttonStyles } from '@/components/ui'
import { AuthPageFrame } from '@/features/auth/auth-page-frame'
import { Link } from '@/features/i18n/navigation'
import type { Locale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { ConfirmAddressForm } from './confirm-address-form'
import { DeadLink } from './dead-link'
import type { LinkKind } from './kinds'
import { NewPasswordForm } from './new-password-form'
import { AccountLinkService } from './service'

const pages = {
  'confirm-address': { Form: ConfirmAddressForm, after: '/', afterLabel: 'continue', key: 'confirm', testId: 'confirm-address-done' },
  'reset-password': { Form: NewPasswordForm, after: '/login', afterLabel: 'signIn', key: 'reset', testId: 'new-password-done' },
} as const

/**
 * The page a link from an email opens: a form with a button while the link works, else what to do next. Opening it only
 * looks. Once the link has done its work, the same page says so, at an address without the token.
 */
export async function LinkPageContent({ done, kind, locale, token }: { done: boolean; kind: LinkKind; locale: Locale; token: string }) {
  if (!parseEmailSettings()) notFound()
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  const { after, afterLabel, Form, key, testId } = pages[kind]

  if (done) {
    return (
      <AuthPageFrame description={t(`${key}DoneDescription`)} title={t(`${key}DoneTitle`)}>
        <Link className={buttonStyles({ className: 'w-full' })} data-testid={testId} href={after}>
          {t(afterLabel)}
        </Link>
      </AuthPageFrame>
    )
  }

  const works = await new AccountLinkService().linkWorks(kind, token)
  return (
    <AuthPageFrame description={t(`${key}Description`)} title={t(`${key}Title`)}>
      {works ? <Form token={token} /> : <DeadLink kind={kind} />}
    </AuthPageFrame>
  )
}
