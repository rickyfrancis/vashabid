import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { SourceService } from '@/features/sources/service'
import { SourcesPageContent } from '@/features/sources/sources-page-content'

type SourcesPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: SourcesPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Sources' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function SourcesPage() {
  const page = await new SourceService().getPage()

  return <SourcesPageContent page={page} />
}
