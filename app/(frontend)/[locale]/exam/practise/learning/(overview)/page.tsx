import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { newDesign } from '@/features/design/rollout.server'
import { newLearning } from '@/features/exam-area/design/screens.server'
import { LearningPageContent } from '@/features/exam-area/learning/learning-screens'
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
  const session = await requireFeature('exam')
  if (await newDesign('exam', session.user)) return newLearning(session)
  return <LearningPageContent material={await learningMaterial()} />
}
