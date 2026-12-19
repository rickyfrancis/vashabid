import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { BatchListPageContent } from '@/features/batches/list-page-content'
import { BatchService } from '@/features/batches/service'
import type { Locale } from '@/features/i18n/types'
import { getLearnerState } from '@/features/learning/learner-state.server'

type BatchListPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: BatchListPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Batches' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function BatchListPage() {
  const [page, learner] = await Promise.all([new BatchService().getListPage(), getLearnerState()])
  const batches = learner?.batchProgress()

  return (
    <BatchListPageContent
      page={page}
      progress={learner && batches ? { batches, currentBatch: learner.currentBatch() } : null}
    />
  )
}
