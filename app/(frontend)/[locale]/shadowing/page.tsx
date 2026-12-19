import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { BackToExamFrom } from '@/features/exam-area/back-to-exam-from'
import type { Locale } from '@/features/i18n/types'
import { ShadowingPageContent } from '@/features/shadowing/shadowing-page-content'
import { getShadowingPage } from '@/features/shadowing/shadowing.server'

type ShadowingPageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<{ from?: string | string[]; sentence?: string | string[] }>
}

export async function generateMetadata({ params }: ShadowingPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Shadowing' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/**
 * Shadowing (#87): `?sentence=example-12` (or `reading-7`) opens the session
 * on that sentence; one that is not there opens the usual session.
 */
export default async function ShadowingPage({ searchParams }: ShadowingPageProps) {
  const { from, sentence } = await searchParams
  return (
    <>
      <BackToExamFrom from={from} />
      <ShadowingPageContent page={await getShadowingPage(typeof sentence === 'string' ? sentence : undefined)} />
    </>
  )
}
