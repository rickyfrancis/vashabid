import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { StrategyScreen } from '@/features/exam-area/study/study-screens'
import { studyLanguageBootScript } from '@/features/exam-area/study/boot'
import { DeviceChoiceScript } from '@/features/exam-area/study/view-script'
import { studySource } from '@/features/exam-area/study/study.server'
import type { Locale } from '@/features/i18n/types'

type HowPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: HowPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const t = await getTranslations({ locale: (await params).locale, namespace: 'ExamStudy' })
  return { title: `${t('strategyLink')} | Schreiben` }
}

/** How the writing part works (#195): the strategy page of Schreiben in English, or in German where chosen. */
export default async function StrategyPage() {
  await requireFeature('exam')
  const source = studySource()
  const [english, german] = await Promise.all([source.strategyPage('schreiben', 'en'), source.strategyPage('schreiben', 'de')])
  if (!english) notFound()
  return (
    <>
      <DeviceChoiceScript script={studyLanguageBootScript} />
      <StrategyScreen pages={german?.language === 'de' ? [english, german] : [english]} />
    </>
  )
}
