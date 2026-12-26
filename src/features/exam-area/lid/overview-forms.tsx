'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button, Select } from '@/components/ui'
import { federalStateKeys, federalStates, type FederalState } from '@/features/exam/lid'
import { FormField } from '../form-field'
import { useOrigin } from '../origin-link'
import { beginLidTest, saveLidSettings, type LidSettingsState } from './actions'

/**
 * The date of the test "Leben in Deutschland" and the learner's federal state (#152). The states keep their German names.
 * The date also weighs in the plan for the day, which only an account with the DTZ has (#213).
 */
export function LidSettingsForm({ date, state, takesDtz }: { date: null | string; state: FederalState | null; takesDtz: boolean }) {
  const t = useTranslations('ExamLid')
  const [status, save, saving] = useActionState<LidSettingsState, FormData>(saveLidSettings, { status: 'idle' })
  // React empties the form after an answer, back to these.
  const shown = status.status === 'invalid' ? status.values : { date: date ?? '', state: state ?? '' }

  return (
    <details className="rounded-2xl border border-border bg-surface-raised px-4" open={state === null || status.status !== 'idle'}>
      <summary className="cursor-pointer py-4 font-semibold text-foreground">{t('settingsTitle')}</summary>
      <form action={save} className="space-y-4 pb-5" noValidate>
        <FormField
          defaultValue={shown.date}
          error={status.status === 'invalid' ? t('invalid') : undefined}
          hint={takesDtz ? t('dateHint') : undefined}
          label={t('date')}
          name="lidDate"
          type="date"
        />
        <div>
          <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor="lid-state">{t('state')}</label>
          <Select defaultValue={shown.state} id="lid-state" key={shown.state} name="lidState">
            <option value="">{t('noStateChosen')}</option>
            {federalStateKeys.map((key) => (
              <option key={key} lang="de" value={key}>{federalStates[key]}</option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-4">
          <Button disabled={saving} type="submit">{t(saving ? 'saving' : 'save')}</Button>
          <p className="text-sm font-semibold text-success" role="status">{status.status === 'saved' && !saving ? t('saved') : ''}</p>
        </div>
      </form>
    </details>
  )
}

/** Begins a test, or goes on with the open one; says why there is none. */
export function BeginTestForm({ isOpen, locale }: { isOpen: boolean; locale: string }) {
  const t = useTranslations('ExamLid')
  const [state, begin, isPending] = useActionState(beginLidTest.bind(null, locale, useOrigin()), null)
  const problem = state?.kind === 'no-state' ? 'noState' : state?.kind === 'no-questions' ? 'noQuestions' : state ? 'beginFailed' : null
  return (
    <form action={begin} className="space-y-2">
      <Button disabled={isPending} size="lg" type="submit">{t(isOpen ? 'goOnTest' : 'beginTest')}</Button>
      {problem && !isPending ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(problem)}</p> : null}
    </form>
  )
}
