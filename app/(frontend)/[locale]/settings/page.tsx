import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { getSession } from '@/features/auth/session.server'
import type { Locale } from '@/features/i18n/types'
import {
  getBatchNumbers,
  getLearningSetup,
} from '@/features/learning-options/learning-setup.server'
import { SettingsPageContent } from '@/features/learning-options/settings-page-content'
import { ai } from '@/lib/ai'

type SettingsPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: SettingsPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'LearningOptions' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

/**
 * Open to everyone: a learner's options live on their profile, a visitor's in
 * a cookie (as do those of an account that has not finished onboarding yet;
 * onboarding then carries them over).
 */
export default async function SettingsPage({ params }: SettingsPageProps) {
  const { locale } = await params
  const [session, setup, batches] = await Promise.all([
    getSession(),
    getLearningSetup(),
    getBatchNumbers(),
  ])

  const agreesToAi = session !== null && (await ai().consent(session.user)).kind === 'agreed'

  return (
    <SettingsPageContent
      agreesToAi={agreesToAi}
      batches={batches}
      dailyNewWordLimit={session?.profile?.dailyNewWordLimit}
      genderImages={session?.profile?.genderImages}
      locale={locale}
      reviewCards={session?.profile?.reviewCards}
      setup={setup}
      signedIn={Boolean(session)}
    />
  )
}
