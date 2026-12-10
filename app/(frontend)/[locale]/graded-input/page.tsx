import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { GradedInputPageContent } from '@/features/graded-input/graded-input-page-content'
import { GradedInputService } from '@/features/graded-input/service'
import type { Locale } from '@/features/i18n/types'

type GradedInputPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: GradedInputPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'GradedInput' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function GradedInputPage() {
  const page = await new GradedInputService().getPage()

  return <GradedInputPageContent page={page} />
}
