import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { LinkPageContent } from '@/features/account-links/link-page-content'
import type { Locale } from '@/features/i18n/types'

type PageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<{ done?: string | string[]; token?: string | string[] }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'AccountLinks' })
  return { title: t('inviteTitle') }
}

/** Opened with the link an invited person gets (#130). `proxy.ts` sends the headers that keep the token to itself. */
export default async function InvitationPage({ params, searchParams }: PageProps) {
  const [{ locale }, { done, token }] = await Promise.all([params, searchParams])

  return <LinkPageContent done={done !== undefined} kind="invitation" locale={locale} token={typeof token === 'string' ? token : ''} />
}
