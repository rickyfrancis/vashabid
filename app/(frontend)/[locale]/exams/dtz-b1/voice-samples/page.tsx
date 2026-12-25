import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import type { Locale } from '@/features/i18n/types'
import { VoiceSamplesPageContent } from '@/features/voice-samples/voice-samples-page-content'
import { voiceSamplesPageOf } from '@/features/voice-samples/voice-samples.server'

type VoiceSamplesPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: VoiceSamplesPageProps): Promise<Metadata> {
  // Nothing tells anybody else that there is a page here.
  if (!(await voiceSamplesPageOf())) notFound()
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'VoiceSamples' })
  return { description: t('metadataDescription'), robots: { follow: false, index: false }, title: t('metadataTitle') }
}

/** Guided voice samples (#133). Practise in the exam area leads here (#136), by a plain `<a>`. */
export default async function VoiceSamplesPage() {
  const page = await voiceSamplesPageOf()
  if (!page) notFound()
  return <VoiceSamplesPageContent {...page} />
}
