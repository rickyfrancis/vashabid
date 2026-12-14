'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Input } from '@/components/ui'
import {
  MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT,
  reviewCardOptionNames,
  type ReviewCardOptions,
} from './review-card-options'

/**
 * The review card options (#88), for a learner: shared-sentence cards and
 * collocation cards, each with its description, and the daily cap of new
 * collocation cards, enabled while collocation cards are on (a disabled field
 * is not posted, so the stored cap stays).
 */
export function ReviewCardOptionsFields({ defaults }: { defaults: ReviewCardOptions }) {
  const t = useTranslations('LearningOptions')
  const baseId = useId()
  const [collocationCards, setCollocationCards] = useState(defaults.collocationCards)
  const capId = `${baseId}-cap`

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
                  defaultChecked={defaults[name]}
                  id={id}
                  name={name}
                  onChange={name === 'collocationCards' ? (event) => setCollocationCards(event.target.checked) : undefined}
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
      <div className="mt-4">
        <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={capId}>
          {t('dailyNewCollocationCardLimitLabel')}
        </label>
        <p className="mb-2 text-sm text-muted" id={`${capId}-description`}>
          {t('dailyNewCollocationCardLimitDescription')}
        </p>
        <Input
          aria-describedby={`${capId}-description`}
          className="max-w-32"
          data-testid="learning-options-collocation-cap"
          defaultValue={defaults.dailyNewCollocationCardLimit}
          disabled={!collocationCards}
          id={capId}
          inputMode="numeric"
          max={MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT}
          min={1}
          name="dailyNewCollocationCardLimit"
          required
          step={1}
          type="number"
        />
      </div>
    </fieldset>
  )
}
