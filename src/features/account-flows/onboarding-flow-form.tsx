'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState, useId, useState } from 'react'

import { Field, Notice, SegmentedControl } from '@/components/ds'
import { submitOnboarding } from '@/features/auth/actions'
import {
  dailyStudyTargets,
  learningGoals,
  practiceStyles,
  supportLanguages,
  type LearningGoal,
  type SupportLanguage,
} from '@/features/auth/constants'
import type { AuthFieldErrors, OnboardingFormState } from '@/features/auth/types'
import { LearningOptionsFields } from '@/features/learning-options/learning-options-fields'
import { recommendedLearningSetup, type LearningSetup } from '@/features/learning-options/options'
import { cefrLevels } from '@/lib/content'
import { ErrorSummary, FlowSubmit, type SummaryItem } from './flow-parts'

const initialState: OnboardingFormState = { status: 'idle' }
const NO_SECONDARY = ''

/** The onboarding questions in the new design: the same questions, the same answer, in the card of the flows. */
export function OnboardingFlowForm({ batches = [1], defaults, learning = recommendedLearningSetup }: {
  batches?: readonly number[]
  learning?: LearningSetup
  defaults?: {
    germanLevel?: string
    learningGoal?: LearningGoal
    primarySupportLanguage?: SupportLanguage
    secondarySupportLanguage?: SupportLanguage | null
  }
}) {
  const locale = useLocale()
  const t = useTranslations('Onboarding')
  const auth = useTranslations('Auth')
  const [state, formAction] = useActionState(submitOnboarding, initialState)
  const base = useId()
  const [primary, setPrimary] = useState<string>(defaults?.primarySupportLanguage ?? locale)
  const [secondary, setSecondary] = useState<string>(defaults?.secondarySupportLanguage ?? NO_SECONDARY)
  const [level, setLevel] = useState<string>(defaults?.germanLevel ?? 'A1')
  const errors: AuthFieldErrors = state.status === 'invalid' ? state.fieldErrors : {}
  const languageOptions = supportLanguages.map((value) => ({ label: t(`language_${value}`), value }))
  const secondaryId = `${base}-secondary`
  const learningId = `${base}-learning`
  const items: SummaryItem[] = [
    ...(errors.secondarySupportLanguage ? [{ id: secondaryId, message: auth(errors.secondarySupportLanguage) }] : []),
    ...(errors.learning ? [{ id: learningId, message: auth(errors.learning) }] : []),
  ]

  return (
    <form action={formAction} className="flow-form flow-form-wide" data-testid="onboarding-form" noValidate>
      <input name="locale" type="hidden" value={locale} />
      <ErrorSummary answer={state} items={items} />
      {state.status === 'unauthenticated' ? <div data-testid="onboarding-error"><Notice tone="warning">{t('errorUnauthenticated')}</Notice></div> : null}

      <div className="flow-group">
        <p className="flow-legend">{t('primaryLanguageLabel')}</p>
        <p className="ds-field-hint">{t('primaryLanguageDescription')}</p>
        <SegmentedControl label={t('primaryLanguageLabel')} name="primarySupportLanguage" onValueChange={setPrimary} options={languageOptions} value={primary} />
      </div>
      <div className="flow-group" id={secondaryId} tabIndex={-1}>
        <p className="flow-legend">{t('secondaryLanguageLabel')}</p>
        <p className="ds-field-hint">{t('secondaryLanguageDescription')}</p>
        <SegmentedControl label={t('secondaryLanguageLabel')} name="secondarySupportLanguage" onValueChange={setSecondary} options={[{ label: t('secondaryNone'), value: NO_SECONDARY }, ...languageOptions]} value={secondary} />
        {errors.secondarySupportLanguage ? <p className="ds-field-error">{auth(errors.secondarySupportLanguage)}</p> : null}
      </div>
      <div className="flow-group">
        <p className="flow-legend">{t('levelLabel')}</p>
        <p className="ds-field-hint">{t('levelDescription')}</p>
        <SegmentedControl label={t('levelLabel')} name="germanLevel" onValueChange={setLevel} options={cefrLevels.map((value) => ({ label: value, value }))} value={level} />
      </div>

      <Field defaultValue={defaults?.learningGoal ?? 'travel'} kind="select" label={t('goalLabel')} name="learningGoal" required>
        {learningGoals.map((value) => <option key={value} value={value}>{t(`goal_${value}`)}</option>)}
      </Field>
      <Field defaultValue="mixed" kind="select" label={t('styleLabel')} name="practiceStyle" required>
        {practiceStyles.map((value) => <option key={value} value={value}>{t(`style_${value}`)}</option>)}
      </Field>
      <Field defaultValue="10" kind="select" label={t('targetLabel')} name="dailyStudyTarget" required>
        {dailyStudyTargets.map((value) => <option key={value} value={value}>{t(`target_${value}`)}</option>)}
      </Field>

      <div id={learningId} tabIndex={-1}>
        <LearningOptionsFields batches={batches} defaults={learning} />
        {errors.learning ? <p className="ds-field-error">{auth(errors.learning)}</p> : null}
      </div>

      <FlowSubmit label={t('submit')} pendingLabel={t('submitting')} testId="onboarding-submit" />
    </form>
  )
}
