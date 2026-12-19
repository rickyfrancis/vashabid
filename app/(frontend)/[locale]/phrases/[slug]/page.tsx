import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import type { Locale } from '@/features/i18n/types'
import { PhraseDetailPageContent } from '@/features/phrases/phrase-detail-page-content'
import { getPhraseDetail } from '@/features/phrases/detail'

type PhraseDetailPageProps = {
  params: Promise<{ locale: Locale; slug: string }>
}


export async function generateMetadata({ params }: PhraseDetailPageProps): Promise<Metadata> {
  const { locale, slug } = await params
  const [phrase, t] = await Promise.all([getPhraseDetail(slug), getTranslations({ locale, namespace: 'Phrases' })])
  if (!phrase) return {}
  return { description: t('detailMetadataDescription', { phrase: phrase.phrase }), title: phrase.phrase }
}

export default async function PhraseDetailPage({ params }: PhraseDetailPageProps) {
  const { slug } = await params
  const phrase = await getPhraseDetail(slug)

  if (!phrase) notFound()

  return <PhraseDetailPageContent phrase={phrase} />
}
