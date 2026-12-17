import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { TermsPageContent } from '@/features/legal/terms-page-content'

type TermsPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: TermsPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Terms' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default function TermsPage() {
  return <TermsPageContent />
}
