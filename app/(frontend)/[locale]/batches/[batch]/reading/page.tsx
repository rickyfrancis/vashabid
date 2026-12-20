import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getReadingPage } from '@/features/reading/detail'
import { getReader } from '@/features/reading/read-marks.server'
import { ReadingPageContent } from '@/features/reading/reading-page-content'

/** Never shown from the client cache (#190): an exercise, a clock or a hand-in, whose state has moved on. */
export const unstable_dynamicStaleTime = 0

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
  const [{ options }, knownWords, reader] = await Promise.all([getLearningSetup(), getKnownWordIds(), getReader()])
  const page = await getReadingPage(batch, options.hideVulgarAndOffensiveWords, knownWords, reader?.findRead ?? null)

  if (!page) notFound()

  return <ReadingPageContent page={page} />
}
