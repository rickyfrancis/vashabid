import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { examsOf } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { ExamsHubContent } from '@/features/exams/hub-content'
import { hubExams } from '@/features/exams/hub.server'
import type { Locale } from '@/features/i18n/types'

type HubPageProps = { params: Promise<{ locale: Locale }> }

/** The account and the exams it may use; no page, and no title, for anybody without one. */
async function holder() {
  const session = await getSession()
  const granted = examsOf(session?.user)
  if (!session || granted.length === 0) notFound()
  return { granted, user: session.user }
}

export async function generateMetadata({ params }: HubPageProps): Promise<Metadata> {
  await holder()
  const t = await getTranslations({ locale: (await params).locale, namespace: 'ExamHub' })
  return { description: t('description'), title: t('title') }
}

/** The exams hub (#215). */
export default async function ExamsHubPage() {
  const { granted, user } = await holder()
  return <ExamsHubContent shown={await hubExams(user, granted, new Date())} />
}
