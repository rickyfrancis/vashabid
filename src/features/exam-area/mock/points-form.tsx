'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { levelAreaPoints } from '@/features/exam/scoring'
import { FormField } from '../form-field'
import { germanAreaNames } from '../results/paper-form-values'
import { typeMockPoints, type PointsFormState } from './actions'

/** Points a person gave Schreiben or Sprechen of a mock exam (#151): typed in, scored the same way as the rest. */
export function PointsForm({ area, mock, points }: { area: 'schreiben' | 'sprechen'; mock: number; points: null | number }) {
  const t = useTranslations('ExamMock.result')
  const results = useTranslations('ExamArea.results')
  const [state, save, saving] = useActionState<PointsFormState, FormData>(typeMockPoints.bind(null, mock, area), { status: 'idle' })
  const { max, step } = levelAreaPoints[area]
  const half = step < 1
  return (
    <form action={save} className="flex flex-wrap items-end gap-3" noValidate>
      <div className="min-w-40 flex-1">
        <FormField
          defaultValue={points === null ? '' : String(points)}
          error={state.status === 'invalid' ? results(half ? 'notValid.half' : 'notValid.whole', { max }) : undefined}
          hint={results(half ? 'halfPointsHint' : 'pointsHint', { max })}
          inputMode={half ? 'decimal' : 'numeric'}
          label={<>{t('typedLabel', { area: results(`areas.${area}`) })} <span className="font-normal text-muted" lang="de">({germanAreaNames[area]})</span></>}
          name="points"
        />
      </div>
      <Button disabled={saving} type="submit">{results(saving ? 'saving' : 'save')}</Button>
      <p className="w-full text-sm font-semibold" role="status">{!saving && state.status === 'saved' ? results('saved') : ''}</p>
    </form>
  )
}
