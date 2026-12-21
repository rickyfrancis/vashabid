import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { newDesign } from '@/features/design/rollout.server'
import { LearningPageContent, LearningScreen } from '@/features/exam-area/learning/learning-screens'
import { learningMaterial } from '@/features/exam-area/study/study.server'
import type { Locale } from '@/features/i18n/types'

type LearningPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: LearningPageProps): Promise<Metadata> {
  await requireFeature('exam')
  const { locale } = await params
  const [t, area] = await Promise.all([getTranslations({ locale, namespace: 'ExamLearning' }), getTranslations({ locale, namespace: 'ExamArea' })])
  return { description: t('metadataDescription'), title: `${t('title')} | ${area('area')}` }
}

/** The Learning tab of Practise (#206): the exam's parts with learning material. */
export default async function LearningPage() {
  const { user } = await requireFeature('exam')
  const [material, redesigned] = await Promise.all([learningMaterial(), newDesign('exam', user)])
  return redesigned ? <LearningScreen material={material} /> : <LearningPageContent material={material} />
}
