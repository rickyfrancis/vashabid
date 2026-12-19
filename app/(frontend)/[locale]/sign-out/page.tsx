import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { SignOutPage } from '@/features/account-flows/pages'
import { getSession } from '@/features/auth/session.server'
import { newDesign } from '@/features/design/rollout.server'
import type { Locale } from '@/features/i18n/types'

type PageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'AccountFlow' })
  return { title: t('signOutTitle') }
}

/** Asks before signing out. Part of the new frame: without it, today's header signs out at once, and there is no page. */
export default async function SignOutRoute({ params }: PageProps) {
  const { locale } = await params
  const session = await getSession()
  if (!(await newDesign('frame', session?.user ?? null))) notFound()
  if (!session) redirect(`/${locale}/login`)
  return <SignOutPage locale={locale} />
}
