'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Input } from '@/components/ui'
import { examPhrasePurposes } from '@/features/exam/phrases'
import {
  DEFAULT_DAILY_NEW_FORM_CARD_LIMIT,
  MAX_DAILY_NEW_PHRASE_CARD_LIMIT,
  MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT,
  MAX_DAILY_NEW_FORM_CARD_LIMIT,
  reviewCardOptionNames,
  type ReviewCardOptionName,
  type ReviewCardOptions,
} from './review-card-options'

/** A daily limit of new cards: enabled while its option is on (a disabled field is not posted, so the stored limit stays). */
function DailyLimitField({
  defaultValue,
  description,
  enabled,
  label,
  max,
  name,
  testId,
}: {
  defaultValue: number
  description: string
  enabled: boolean
  label: string
  max: number
  name: string
  testId: string
}) {
  const id = useId()
  return (
    <div className="mt-4">
      <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id}>
        {label}
      </label>
      <p className="mb-2 text-sm text-muted" id={`${id}-description`}>
        {description}
      </p>
      <Input
        aria-describedby={`${id}-description`}
        className="max-w-32"
        data-testid={testId}
        defaultValue={defaultValue}
        disabled={!enabled}
        id={id}
        inputMode="numeric"
        max={max}
        min={1}
        name={name}
        required
        step={1}
        type="number"
      />
    </div>
  )
}

/**
 * The review card options (#88, #93), for a learner: shared-sentence cards,
 * collocation cards and form cards, each with its description, and the daily
 * limits of new collocation cards and new form cards, each enabled while its
 * option is on.
 */
export function ReviewCardOptionsFields({ defaults }: { defaults: ReviewCardOptions }) {
  const t = useTranslations('LearningOptions')
  const baseId = useId()
  const [on, setOn] = useState<Record<ReviewCardOptionName, boolean>>({
    collocationCards: defaults.collocationCards,
    formCards: defaults.formCards === true,
    sharedSentenceCards: defaults.sharedSentenceCards,
  })

  return (
    <fieldset>
      <legend className="text-sm font-semibold text-foreground">{t('reviewCardsLegend')}</legend>
      <p className="mt-1 text-sm text-muted">{t('reviewCardsDescription')}</p>
      <ul className="mt-4 space-y-3">
        {reviewCardOptionNames.map((name) => {
          const id = `${baseId}-${name}`
          return (
            <li key={name}>
              <label
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface-muted p-4 transition hover:border-brand-300 dark:hover:border-brand-700"
                htmlFor={id}
              >
                <input
                  aria-describedby={`${id}-description`}
                  className="mt-1 size-4 shrink-0 accent-brand-700"
                  data-testid={`review-card-option-${name}`}
                  defaultChecked={defaults[name] === true}
                  id={id}
                  name={name}
                  onChange={(event) => {
                    const { checked } = event.target
                    setOn((current) => ({ ...current, [name]: checked }))
                  }}
                  type="checkbox"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{t(`option_${name}`)}</span>
                  <span className="mt-1 block text-sm text-muted" id={`${id}-description`}>
                    {t(`option_${name}_description`)}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <DailyLimitField
        defaultValue={defaults.dailyNewCollocationCardLimit}
        description={t('dailyNewCollocationCardLimitDescription')}
        enabled={on.collocationCards}
        label={t('dailyNewCollocationCardLimitLabel')}
        max={MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT}
        name="dailyNewCollocationCardLimit"
        testId="learning-options-collocation-cap"
      />
      <DailyLimitField
        defaultValue={defaults.dailyNewFormCardLimit ?? DEFAULT_DAILY_NEW_FORM_CARD_LIMIT}
        description={t('dailyNewFormCardLimitDescription')}
        enabled={on.formCards}
        label={t('dailyNewFormCardLimitLabel')}
        max={MAX_DAILY_NEW_FORM_CARD_LIMIT}
        name="dailyNewFormCardLimit"
        testId="learning-options-form-card-limit"
      />
      {defaults.exam ? <PhraseCardFields defaults={defaults.exam} /> : null}
    </fieldset>
  )
}

/** Phrase cards (#147), for an account with the exam area: new ones a day, and the purposes the learner wants. */
function PhraseCardFields({ defaults }: { defaults: NonNullable<ReviewCardOptions['exam']> }) {
  const t = useTranslations('LearningOptions')
  const phrases = useTranslations('ExamPhrases')
  const baseId = useId()
  return (
    <fieldset className="mt-6 rounded-xl border border-border bg-surface-muted p-4" data-testid="phrase-card-options" id="phrase-cards">
      <legend className="px-1 text-sm font-semibold text-foreground">{t('phraseCardsLegend')}</legend>
      <p className="text-sm text-muted">{t('phraseCardsDescription')}</p>
      <DailyLimitField
        defaultValue={defaults.dailyNewPhraseCardLimit}
        description={t('dailyNewPhraseCardLimitDescription')}
        enabled
        label={t('dailyNewPhraseCardLimitLabel')}
        max={MAX_DAILY_NEW_PHRASE_CARD_LIMIT}
        name="dailyNewPhraseCardLimit"
        testId="learning-options-phrase-card-limit"
      />
      <p className="mt-4 text-sm font-semibold text-foreground">{t('phrasePurposesLabel')}</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {examPhrasePurposes.map((purpose) => (
          <li key={purpose}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground" htmlFor={`${baseId}-${purpose}`}>
              <input
                className="size-5 shrink-0 accent-brand-700"
                defaultChecked={!defaults.purposesOff.includes(purpose)}
                id={`${baseId}-${purpose}`}
                name="phrasePurpose"
                type="checkbox"
                value={purpose}
              />
              {phrases(`purposes.${purpose}`)}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}
