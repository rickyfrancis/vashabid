import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getReadingPage } from '@/features/reading/detail'
import { ReadingPageContent } from '@/features/reading/reading-page-content'

type ReadingPageProps = {
  params: Promise<{ batch: string; locale: Locale }>
}

export async function generateMetadata({ params }: ReadingPageProps): Promise<Metadata> {
  const { batch, locale } = await params
  const [page, t] = await Promise.all([getReadingPage(batch), getTranslations({ locale, namespace: 'Reading' })])
  if (!page) return {}

  return {
    description: t('metadataDescription', { batch: page.batch }),
    title: t('metadataTitle', { batch: page.batch }),
  }
}

export default async function ReadingPage({ params }: ReadingPageProps) {
  const { batch } = await params
  const { options } = await getLearningSetup()
  const page = await getReadingPage(batch, options.hideVulgarAndOffensiveWords)

  if (!page) notFound()

  return <ReadingPageContent page={page} />
}
