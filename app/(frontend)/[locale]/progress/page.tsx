import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { ProgressPageContent } from '@/features/progress/progress-page-content'
import { progressForSession } from '@/features/progress/progress.server'

type ProgressPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: ProgressPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Progress' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/**
 * The progress view (#40): a learner's vocabulary, coverage and its history,
 * reviews, batches, CEFR levels, grammar and comprehensible sentences. Opening
 * it keeps the day's progress snapshot. A visitor is asked to sign in.
 */
export default async function ProgressPage() {
  const progress = await progressForSession()
  const view = progress ? await progress.service.getProgress(progress.learner, new Date()) : null

  return <ProgressPageContent progress={view} />
}
