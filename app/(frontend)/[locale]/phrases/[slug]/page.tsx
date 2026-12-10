import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import type { Locale } from '@/features/i18n/types'
import { PhraseDetailPageContent } from '@/features/phrases/phrase-detail-page-content'
import { PhraseService } from '@/features/phrases/service'

type PhraseDetailPageProps = {
  params: Promise<{ locale: Locale; slug: string }>
}

const getPhrase = cache((slug: string) => new PhraseService().getDetailPage(slug))

export async function generateMetadata({ params }: PhraseDetailPageProps): Promise<Metadata> {
  const { locale, slug } = await params
  const [phrase, t] = await Promise.all([getPhrase(slug), getTranslations({ locale, namespace: 'Phrases' })])
  if (!phrase) return {}
  return { description: t('detailMetadataDescription', { phrase: phrase.phrase }), title: phrase.phrase }
}

export default async function PhraseDetailPage({ params }: PhraseDetailPageProps) {
  const { slug } = await params
  const phrase = await getPhrase(slug)

  if (!phrase) notFound()

  return <PhraseDetailPageContent phrase={phrase} />
}
