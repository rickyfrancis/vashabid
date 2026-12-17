'use client'

import { useTranslations } from 'next-intl'
import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { Badge, Select } from '@/components/ui'
import { PlacementTest } from '@/features/placement-test/placement-test-dialog'
import {
  learningOptionNames,
  recommendedLearningOptionNames,
  type LearningSetup,
} from './options'

/**
 * The learning options and the batch, as onboarding and settings both ask
 * them. Uncontrolled: a checked box posts `on`, and `learningSetupFromForm`
 * reads the post on the server.
 *
 * `batchKind` names the batch the way it is used: a learner's starting batch,
 * or a visitor's current batch. The placement test beside it (#56) can fill it in.
 */
export function LearningOptionsFields({
  batchKind = 'starting',
  batches,
  defaults,
}: {
  batchKind?: 'current' | 'starting'
  batches: readonly number[]
  defaults: LearningSetup
}) {
  const t = useTranslations('LearningOptions')
  const placement = useTranslations('PlacementTest')
  const baseId = useId()
  const batchField = useRef<HTMLSelectElement>(null)
  const [suggested, setSuggested] = useState<number | null>(null)
  // The stored and the suggested batch are always offered, even if the batch list does not hold them.
  const offered = [...new Set([...batches, defaults.batch, ...(suggested ? [suggested] : [])])].sort(
    (a, b) => a - b,
  )

  function fillIn(batch: number) {
    // The option has to be there before the field can take its value.
    flushSync(() => setSuggested(batch))
    if (!batchField.current) return
    batchField.current.value = String(batch)
    batchField.current.focus()
  }

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-sm font-semibold text-foreground">{t('legend')}</legend>
        <p className="mt-1 text-sm text-muted">{t('description')}</p>
        <ul className="mt-4 space-y-3">
          {learningOptionNames.map((name) => {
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
                    data-testid={`learning-option-${name}`}
                    defaultChecked={defaults.options[name]}
                    id={id}
                    name={name}
                    type="checkbox"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                      {t(`option_${name}`)}
                      {recommendedLearningOptionNames.includes(name) ? (
                        <Badge tone="accent">{t('recommended')}</Badge>
                      ) : null}
                    </span>
                    <span className="mt-1 block text-sm text-muted" id={`${id}-description`}>
                      {t(`option_${name}_description`)}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <div>
        <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={`${baseId}-batch`}>
          {t(batchKind === 'current' ? 'currentBatchLabel' : 'startingBatchLabel')}
        </label>
        <p className="mb-2 text-sm text-muted" id={`${baseId}-batch-description`}>
          {t(batchKind === 'current' ? 'currentBatchDescription' : 'startingBatchDescription')}
        </p>
        <Select
          aria-describedby={`${baseId}-batch-description`}
          data-testid="learning-options-batch"
          defaultValue={String(defaults.batch)}
          id={`${baseId}-batch`}
          // After a save React resets the form, and a list would go back to the batch the page
          // loaded with. A new one starts from the batch just saved.
          key={defaults.batch}
          name="batch"
          onChange={() => setSuggested(null)}
          ref={batchField}
        >
          {offered.map((batch) => (
            <option key={batch} value={batch}>
              {t('batchOption', { batch })}
            </option>
          ))}
        </Select>
        {suggested === null || suggested === defaults.batch ? null : (
          <p className="mt-2 text-sm text-foreground" data-testid="placement-test-filled-in" role="status">
            {placement('filledIn', { batch: suggested })}
          </p>
        )}
        <div className="mt-3">
          <PlacementTest batchKind={batchKind} onAccept={fillIn} />
        </div>
      </div>
    </div>
  )
}
