import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { newDesign } from '@/features/design/rollout.server'
import { OnboardingPage as OnboardingFlowPage } from '@/features/account-flows/onboarding-page'
import { OnboardingPageContent } from '@/features/auth/onboarding-page-content'
import { getSession } from '@/features/auth/session.server'
import type { Locale } from '@/features/i18n/types'
import {
  getBatchNumbers,
  getVisitorLearningSetup,
} from '@/features/learning-options/learning-setup.server'
import { recommendedLearningSetup } from '@/features/learning-options/options'

type OnboardingPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({
  params,
}: OnboardingPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Onboarding' })

  return { description: t('description'), title: t('title') }
}

export default async function OnboardingPage({ params }: OnboardingPageProps) {
  const { locale } = await params
  const session = await getSession()

  // Onboarding writes to the signed-in account, so there is nothing to show and
  // nowhere to write without one.
  if (!session) redirect(`/${locale}/login`)

  // A learner revisiting onboarding sees their stored options; a visitor who
  // just signed up sees the options they chose in this browser (carried
  // over); anyone else the recommended ones.
  const [batches, visitor] = await Promise.all([getBatchNumbers(), getVisitorLearningSetup()])
  const learning = session.profile?.learning ?? visitor ?? recommendedLearningSetup

  if (await newDesign('frame', session.user)) return <OnboardingFlowPage batches={batches} learning={learning} locale={locale} session={session} />

  return (
    <OnboardingPageContent
      batches={batches}
      learning={learning}
      locale={locale}
      session={session}
    />
  )
}
