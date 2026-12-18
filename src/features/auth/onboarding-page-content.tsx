import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout'
import { Card } from '@/components/ui'
import { hasFeature } from '@/features/account-features/features'
import type { Locale } from '@/features/i18n/types'
import type { LearningSetup } from '@/features/learning-options/options'
import { OnboardingForm } from './onboarding-form'
import type { Session } from './types'

export async function OnboardingPageContent({
  batches,
  learning,
  locale,
  session,
}: {
  batches: readonly number[]
  learning: LearningSetup
  locale: Locale
  session: Session
}) {
  const t = await getTranslations({ locale, namespace: 'Onboarding' })

  return (
    <PageContainer className="flex-1 py-12 sm:py-16" size="narrow">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t('title')}
        </h1>
        <p className="mt-3 text-base leading-7 text-muted">
          {t('description')}
        </p>

        <Card className="mt-8 p-6 sm:p-8">
          {/*
            Existing answers are passed back in so a learner revisiting
            onboarding edits their profile rather than starting over.
          */}
          <OnboardingForm
            batches={batches}
            learning={learning}
            defaults={{
              germanLevel: session.profile?.germanLevel,
              // The goal they chose; somebody invited for the exam starts with passing it.
              learningGoal: session.profile?.learningGoal ?? (hasFeature(session.user, 'exam') ? 'exam' : undefined),
              primarySupportLanguage: session.profile?.primarySupportLanguage,
              secondarySupportLanguage:
                session.profile?.secondarySupportLanguage,
            }}
          />
        </Card>
      </div>
    </PageContainer>
  )
}
