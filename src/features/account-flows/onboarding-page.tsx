import { getTranslations } from 'next-intl/server'

import { hasFeature } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import type { Locale } from '@/features/i18n/types'
import type { LearningSetup } from '@/features/learning-options/options'
import { FlowCard } from './flow-parts'
import { OnboardingFlowForm } from './onboarding-flow-form'

/**
 * Onboarding in the new design. In a module of its own: its form brings the placement test's server action, which the
 * pages open to visitors (sign-in and the mail links) must not carry.
 */
export async function OnboardingPage({ batches, learning, locale, session }: { batches: readonly number[]; learning: LearningSetup; locale: Locale; session: Session }) {
  const t = await getTranslations({ locale, namespace: 'Onboarding' })
  return (
    <FlowCard description={t('description')} title={t('title')} wide>
      <OnboardingFlowForm
        batches={batches}
        defaults={{
          germanLevel: session.profile?.germanLevel,
          learningGoal: session.profile?.learningGoal ?? (hasFeature(session.user, 'exam') ? 'exam' : undefined),
          primarySupportLanguage: session.profile?.primarySupportLanguage,
          secondarySupportLanguage: session.profile?.secondarySupportLanguage,
        }}
        learning={learning}
      />
    </FlowCard>
  )
}
