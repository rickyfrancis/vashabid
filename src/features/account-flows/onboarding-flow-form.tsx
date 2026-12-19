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
/** The answers that have a place of their own on the form. */
const fields = ['primarySupportLanguage', 'secondarySupportLanguage', 'germanLevel', 'learningGoal', 'practiceStyle', 'dailyStudyTarget', 'learning']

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
  const fieldId = (field: string) => `${base}-${field}`
  const errorId = (field: string) => `${base}-${field}-error`
  const formId = `${base}-form`
  const message = (field: string) => (errors[field] ? auth(errors[field]) : undefined)
  // Whatever the server refused, so that no answer comes back with nothing said; without a field of its own, the form.
  const items: SummaryItem[] = Object.entries(errors).map(([field, key]) => ({ id: fields.includes(field) ? fieldId(field) : formId, message: auth(key) }))
  const inline = (field: string) => (errors[field] ? <p className="ds-field-error" id={errorId(field)}>{message(field)}</p> : null)
  const described = (field: string) => [`${base}-${field}-hint`, errors[field] ? errorId(field) : ''].join(' ').trim()
  const group = (field: string) => ({ 'aria-describedby': described(field), 'aria-invalid': errors[field] ? true : undefined })

  return (
    <form action={formAction} className="flow-form flow-form-wide" data-testid="onboarding-form" id={formId} noValidate tabIndex={-1}>
      <input name="locale" type="hidden" value={locale} />
      <ErrorSummary answer={state} items={items} />
      {state.status === 'unauthenticated' ? <div data-testid="onboarding-error"><Notice tone="warning">{t('errorUnauthenticated')}</Notice></div> : null}

      <div className="flow-group" id={fieldId('primarySupportLanguage')} tabIndex={-1}>
        <p className="flow-legend">{t('primaryLanguageLabel')}</p>
        <p className="ds-field-hint" id={`${base}-primarySupportLanguage-hint`}>{t('primaryLanguageDescription')}</p>
        <SegmentedControl label={t('primaryLanguageLabel')} name="primarySupportLanguage" {...group('primarySupportLanguage')} onValueChange={setPrimary} options={languageOptions} value={primary} />
        {inline('primarySupportLanguage')}
      </div>
      <div className="flow-group" id={fieldId('secondarySupportLanguage')} tabIndex={-1}>
        <p className="flow-legend">{t('secondaryLanguageLabel')}</p>
        <p className="ds-field-hint" id={`${base}-secondarySupportLanguage-hint`}>{t('secondaryLanguageDescription')}</p>
        <SegmentedControl label={t('secondaryLanguageLabel')} name="secondarySupportLanguage" {...group('secondarySupportLanguage')} onValueChange={setSecondary} options={[{ label: t('secondaryNone'), value: NO_SECONDARY }, ...languageOptions]} value={secondary} />
        {inline('secondarySupportLanguage')}
      </div>
      <div className="flow-group" id={fieldId('germanLevel')} tabIndex={-1}>
        <p className="flow-legend">{t('levelLabel')}</p>
        <p className="ds-field-hint" id={`${base}-germanLevel-hint`}>{t('levelDescription')}</p>
        <SegmentedControl label={t('levelLabel')} name="germanLevel" {...group('germanLevel')} onValueChange={setLevel} options={cefrLevels.map((value) => ({ label: value, value }))} value={level} />
        {inline('germanLevel')}
      </div>

      <Field defaultValue={defaults?.learningGoal ?? 'travel'} error={message('learningGoal')} id={fieldId('learningGoal')} kind="select" label={t('goalLabel')} name="learningGoal" required>
        {learningGoals.map((value) => <option key={value} value={value}>{t(`goal_${value}`)}</option>)}
      </Field>
      <Field defaultValue="mixed" error={message('practiceStyle')} id={fieldId('practiceStyle')} kind="select" label={t('styleLabel')} name="practiceStyle" required>
        {practiceStyles.map((value) => <option key={value} value={value}>{t(`style_${value}`)}</option>)}
      </Field>
      <Field defaultValue="10" error={message('dailyStudyTarget')} id={fieldId('dailyStudyTarget')} kind="select" label={t('targetLabel')} name="dailyStudyTarget" required>
        {dailyStudyTargets.map((value) => <option key={value} value={value}>{t(`target_${value}`)}</option>)}
      </Field>

      <div id={fieldId('learning')} tabIndex={-1}>
        <div aria-describedby={errors.learning ? errorId('learning') : undefined} aria-invalid={errors.learning ? true : undefined} role="group">
          <LearningOptionsFields batches={batches} defaults={learning} />
        </div>
        {inline('learning')}
      </div>

      <FlowSubmit label={t('submit')} pendingLabel={t('submitting')} testId="onboarding-submit" />
    </form>
  )
}
