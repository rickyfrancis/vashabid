import { getTranslations } from 'next-intl/server'

import { PageContainer } from '@/components/layout'
import { Card } from '@/components/ui'
import { AccountSection } from '@/features/account/account-section'
import { StartPageChoice, type StartPageChoiceProps } from '@/features/exams/start-page-choice'
import { InstallEntry } from '@/features/installable-app/install-entry'
import type { Locale } from '@/features/i18n/types'
import { LearningOptionsForm } from './learning-options-form'
import type { LearningSetup } from './options'
import type { ReviewCardOptions } from './review-card-options'

export async function SettingsPageContent({
  agreesToAi = false,
  batches,
  dailyNewWordLimit,
  genderImages,
  locale,
  reviewCards,
  setup,
  signedIn,
  startPage,
}: {
  /** Whether the account's texts may go to the provider of AI (#140). */
  agreesToAi?: boolean
  batches: readonly number[]
  dailyNewWordLimit?: number
  genderImages?: boolean
  locale: Locale
  reviewCards?: ReviewCardOptions
  setup: LearningSetup
  signedIn: boolean
  /** Where the account starts (#213); nothing is shown without an exam to choose. */
  startPage?: Omit<StartPageChoiceProps, 'look'>
}) {
  const t = await getTranslations({ locale, namespace: 'LearningOptions' })

  return (
    <PageContainer className="flex-1 py-12 sm:py-16" size="narrow">
      <div className="mx-auto max-w-2xl">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t('title')}
        </h1>
        <p className="mt-3 text-base leading-7 text-muted">{t('pageDescription')}</p>

        <Card className="mt-8 p-6 sm:p-8">
          <LearningOptionsForm
            batches={batches}
            dailyNewWordLimit={dailyNewWordLimit}
            genderImages={genderImages}
            reviewCards={reviewCards}
            setup={setup}
            signedIn={signedIn}
          />
        </Card>

        {startPage && startPage.granted.length > 0 ? (
          <Card className="mt-6 p-6 sm:p-8">
            <StartPageChoice {...startPage} look="ui" />
          </Card>
        ) : null}

        <InstallEntry />

        {signedIn ? <AccountSection agreesToAi={agreesToAi} /> : null}
      </div>
    </PageContainer>
  )
}
