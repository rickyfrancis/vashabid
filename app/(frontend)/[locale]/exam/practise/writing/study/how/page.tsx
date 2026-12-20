import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { StrategyScreen } from '@/features/exam-area/study/study-screens'
import { studySource } from '@/features/exam-area/study/study.server'
import type { Locale } from '@/features/i18n/types'

type HowPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: HowPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const t = await getTranslations({ locale: (await params).locale, namespace: 'ExamStudy' })
  return { title: t('strategyLink') }
}

/** How the writing part works (#195): the strategy page of Schreiben. The bundle has English and German; Bangla readers get English. */
export default async function StrategyPage() {
  await requireFeature('exam')
  const page = await studySource().strategyPage('schreiben', 'en')
  if (!page) notFound()
  return <StrategyScreen page={page} />
}
