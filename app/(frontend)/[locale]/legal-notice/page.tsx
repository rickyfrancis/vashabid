import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { Locale } from '@/features/i18n/types'
import { LegalNoticePageContent } from '@/features/legal/legal-notice-page-content'
import { parseOperator } from '@/lib/operator'

type LegalNoticePageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: LegalNoticePageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'LegalNotice' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default function LegalNoticePage() {
  return <LegalNoticePageContent operator={parseOperator()} />
}
