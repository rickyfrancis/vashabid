import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { StudyListScreen } from '@/features/exam-area/study/study-screens'
import { studiedKeys, studySource } from '@/features/exam-area/study/study.server'
import type { Locale } from '@/features/i18n/types'

type StudyPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: StudyPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const t = await getTranslations({ locale: (await params).locale, namespace: 'ExamStudy' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/** The study section for Schreiben (#195): the strategy page first, then the study letters. */
export default async function StudyListPage() {
  await requireFeature('exam')
  const source = studySource()
  const [letters, strategy, studied] = await Promise.all([source.letters(), source.strategyPage('schreiben', 'en'), studiedKeys()])
  return <StudyListScreen letters={letters} strategy={strategy} studied={studied} />
}
