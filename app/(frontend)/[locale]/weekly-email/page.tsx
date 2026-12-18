import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { StopPageContent } from '@/features/exam-area/weekly/stop-page-content'

type PageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<{ account?: string | string[]; token?: string | string[] }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'WeeklyEmailStop' })
  return { description: t('description'), title: t('title') }
}

/** The weekly email's link (#161): no sign-in. `proxy.ts` sends the headers that keep the token in the address to itself. */
export default async function WeeklyEmailPage({ searchParams }: PageProps) {
  const { account, token } = await searchParams
  return <StopPageContent account={typeof account === 'string' ? account : ''} token={typeof token === 'string' ? token : ''} />
}
