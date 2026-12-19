import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

import type { Locale } from '@/features/i18n/types'
import { PhraseListPageContent } from '@/features/phrases/phrase-list-page-content'
import { PhraseService } from '@/features/phrases/service'
import type { PhraseListSearchParams } from '@/features/phrases/types'

type PhraseListPageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<PhraseListSearchParams>
}

export async function generateMetadata({ params }: PhraseListPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Phrases' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function PhraseListPage({ params, searchParams }: PhraseListPageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams])
  const result = await new PhraseService().getListPage(query)

  if (result.kind === 'redirect') {
    const canonicalQuery = new URLSearchParams(result.query).toString()
    redirect(`/${locale}/phrases${canonicalQuery ? `?${canonicalQuery}` : ''}`)
  }

  return <PhraseListPageContent page={result.page} />
}
