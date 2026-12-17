'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { levelAreas } from '@/features/exam/parts'
import { levelAreaPoints } from '@/features/exam/scoring'
import type { Day } from '../days'
import { FormField, useFirstMistake } from '../form-field'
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
  const form = useFirstMistake(state.status === 'invalid' ? state : null)

  return (
    <form action={save} className="space-y-4" noValidate ref={form}>
      <p className="text-sm text-muted">{t('emptyHint')}</p>
      {levelAreas.map((area, index) => {
        const { max, step } = levelAreaPoints[area]
        const half = step < 1
        return (
          <FormField
            defaultValue={shown[area]}
            error={errors[area] ? t(half ? 'notValid.half' : 'notValid.whole', { max }) : index === 0 && errors.points ? t('notValid.points') : undefined}
            hint={t(half ? 'halfPointsHint' : 'pointsHint', { max })}
            inputMode={half ? 'decimal' : 'numeric'}
            key={area}
            label={<>{t(`areas.${area}`)} <span className="font-normal text-muted" lang="de">({germanAreaNames[area]})</span></>}
            name={area}
          />
        )
      })}
      <FormField defaultValue={shown.day} error={errors.day && t('notValid.day')} label={t('day')} max={today} name="day" type="date" />
      <FormField
        defaultValue={shown.name}
        error={errors.name && t('notValid.name', { max: MAX_NAME_LENGTH })}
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
