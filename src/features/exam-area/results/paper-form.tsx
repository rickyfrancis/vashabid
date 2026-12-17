'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useId, type ComponentProps, type ReactNode } from 'react'

import { Button, Input } from '@/components/ui'
import { levelAreas } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import type { Day } from '../days'
import { savePaper, type PaperFormState } from './actions'
import { MAX_NAME_LENGTH } from './paper'
import { germanAreaNames, type PaperFormValues } from './paper-form-values'

/** The points of a practice exam on paper: a new one, or one to correct (`id`). */
export function PaperForm({ id, today, values }: { id: null | number; today: Day; values: PaperFormValues }) {
  const t = useTranslations('ExamArea.results')
  const [state, save, saving] = useActionState<PaperFormState, FormData>(savePaper.bind(null, id), { status: 'idle' })
  const errors = state.status === 'invalid' ? state.errors : {}
  // React empties the form after an answer, back to these.
  const shown = state.status === 'invalid' ? state.values : values

  return (
    <form action={save} className="space-y-4" noValidate>
      <p className="text-sm text-muted">{t('emptyHint')}</p>
      {levelAreas.map((area) => {
        const { max, step } = levelAreaPoints[area]
        const half = step < 1
        return (
          <Field
            defaultValue={shown[area]}
            error={errors[area] && t(half ? 'errors.half' : 'errors.whole', { max })}
            hint={t(half ? 'halfPointsHint' : 'pointsHint', { max })}
            inputMode={half ? 'decimal' : 'numeric'}
            key={area}
            label={<>{t(`areas.${area}`)} <span className="font-normal text-muted" lang="de">({germanAreaNames[area]})</span></>}
            name={area}
          />
        )
      })}
      {errors.points ? <p className="text-sm font-medium text-error dark:text-accent-300" role="alert">{t('errors.points')}</p> : null}
      <Field defaultValue={shown.day} error={errors.day && t('errors.day')} label={t('day')} max={today} name="day" type="date" />
      <Field
        defaultValue={shown.name}
        error={errors.name && t('errors.name', { max: MAX_NAME_LENGTH })}
        hint={t('nameHint')}
        label={t('name')}
        maxLength={MAX_NAME_LENGTH}
        name="name"
      />
      <div className="flex items-center gap-4">
        <Button disabled={saving} type="submit">{t(saving ? 'saving' : 'save')}</Button>
        <p className="text-sm font-semibold" role="status">
          {saving ? '' : state.status === 'saved' ? t('saved') : state.status === 'gone' ? t('saveFailed') : ''}
        </p>
      </div>
    </form>
  )
}

function Field({ error, hint, label, ...input }: ComponentProps<'input'> & { error?: ReactNode; hint?: string; label: ReactNode }) {
  const id = useId()
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div>
      <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id}>{label}</label>
      <Input {...input} aria-describedby={described || undefined} aria-invalid={error ? true : undefined} id={id} />
      {hint ? <p className="mt-1 text-sm text-muted" id={`${id}-hint`}>{hint}</p> : null}
      {error ? <p className="mt-1 text-sm font-medium text-error dark:text-accent-300" id={`${id}-error`}>{error}</p> : null}
    </div>
  )
}
