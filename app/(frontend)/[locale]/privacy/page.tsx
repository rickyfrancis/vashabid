import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { PrivacyPageContent } from '@/features/legal/privacy-page-content'
import { parseOperator } from '@/lib/operator'

type PrivacyPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: PrivacyPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Privacy' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default function PrivacyPage() {
  return <PrivacyPageContent operator={parseOperator()} />
}
