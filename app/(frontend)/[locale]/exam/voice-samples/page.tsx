import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import type { Locale } from '@/features/i18n/types'
import { VoiceSamplesPageContent } from '@/features/voice-samples/voice-samples-page-content'
import { getVisitor, voiceSampleService } from '@/features/voice-samples/voice-samples.server'

type VoiceSamplesPageProps = { params: Promise<{ locale: Locale }> }

export async function generateMetadata({ params }: VoiceSamplesPageProps): Promise<Metadata> {
  // Nothing tells anybody else that there is a page here.
  if (!(await getVisitor())?.mayRecord) notFound()
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'VoiceSamples' })
  return { description: t('metadataDescription'), robots: { follow: false, index: false }, title: t('metadataTitle') }
}

/** Guided voice samples (#133), for accounts with the exam feature. No page links here: an admin passes the address on. */
export default async function VoiceSamplesPage() {
  const visitor = await getVisitor()
  if (!visitor?.mayRecord) notFound()
  return <VoiceSamplesPageContent samples={await voiceSampleService().list(visitor.id)} />
}
