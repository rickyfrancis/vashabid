import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { BatchPageContent } from '@/features/batches/batch-page-content'
import { getBatchPage } from '@/features/batches/detail'
import type { Locale } from '@/features/i18n/types'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getLearnerState } from '@/features/learning/learner-state.server'

type BatchPageProps = {
  params: Promise<{ batch: string; locale: Locale }>
}

export async function generateMetadata({ params }: BatchPageProps): Promise<Metadata> {
  const { batch, locale } = await params
  const [page, t] = await Promise.all([
    getBatchPage(batch),
    getTranslations({ locale, namespace: 'Batches' }),
  ])
  if (!page) return {}

  const spoken = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    style: 'percent',
  }).format(page.coverage.spoken / 100)
  return {
    description: t('metadataBatchDescription', {
      batch: page.batch,
      count: page.wordCount,
      spoken,
    }),
    title: t('metadataBatchTitle', { batch: page.batch }),
  }
}

export default async function BatchPage({ params }: BatchPageProps) {
  const { batch } = await params
  const [{ options }, learner] = await Promise.all([getLearningSetup(), getLearnerState()])
  const page = await getBatchPage(batch, options.hideVulgarAndOffensiveWords)

  if (!page) notFound()

  return <BatchPageContent page={page} progress={learner?.progressOf(page.batch) ?? null} />
}
