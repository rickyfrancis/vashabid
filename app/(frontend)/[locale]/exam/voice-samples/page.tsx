import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import type { Locale } from '@/features/i18n/types'
import { VoiceSamplesPageContent } from '@/features/voice-samples/voice-samples-page-content'
import { getVisitor, voiceSampleService } from '@/features/voice-samples/voice-samples.server'

type VoiceSamplesPageProps = { params: Promise<{ locale: Locale }> }

/**
 * The page of this account: to record with the exam feature; without it, only to delete what was sent before an admin
 * switched the feature off. Null when there is none. Asked once for a request.
 */
const pageOfAccount = cache(async () => {
  const visitor = await getVisitor()
  if (!visitor) return null
  const samples = await voiceSampleService().list(visitor.id)
  return visitor.mayRecord || samples.length > 0 ? { mayRecord: visitor.mayRecord, samples } : null
})

export async function generateMetadata({ params }: VoiceSamplesPageProps): Promise<Metadata> {
  // Nothing tells anybody else that there is a page here.
  if (!(await pageOfAccount())) notFound()
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'VoiceSamples' })
  return { description: t('metadataDescription'), robots: { follow: false, index: false }, title: t('metadataTitle') }
}

/** Guided voice samples (#133). Practise in the exam area leads here (#136), by a plain `<a>`. */
export default async function VoiceSamplesPage() {
  const page = await pageOfAccount()
  if (!page) notFound()
  return <VoiceSamplesPageContent {...page} />
}
