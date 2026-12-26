'use client'

import { SlidersHorizontal } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState, useEffect, useId, useRef } from 'react'

import { Button, Field, IconButton, Sheet } from '@/components/ds'
import { federalStateKeys, federalStates, type FederalState } from '@/features/exam/lid'
import { ThemePicker } from '@/features/design/theme-picker'
import type { DesignPreferences } from '@/features/design/preferences'
import { StartPageChoice, type StartPageChoiceProps } from '@/features/exams/start-page-choice'
import { Link } from '@/features/i18n/navigation'
import { useSettings } from '../design/settings-context'
import { saveLidSettings, type LidSettingsState } from './actions'

interface Props {
  date: null | string
  preferences: DesignPreferences
  startPage: Omit<StartPageChoiceProps, 'look'>
  state: FederalState | null
  takesDtz: boolean
}

/**
 * The settings of "Leben in Deutschland" as a sheet over its overview (#216): the look, the date of the test and the
 * learner's federal state, the start page and the account. It opens by the button here and by the one on the page.
 */
export function LidSettingsSheet({ date, preferences, startPage, state, takesDtz }: Props) {
  const t = useTranslations('ExamHome.settings')
  const [open, set] = useSettings()
  return (
    <div className="ds-root flex justify-end bg-transparent">
      <IconButton label={t('title')} onClick={() => set('open')}>
        <SlidersHorizontal aria-hidden="true" className="ds-icon" />
      </IconButton>
      <Sheet closeLabel={t('close')} doneLabel={t('done')} onClose={() => set('closed')} open={open !== 'closed'} title={t('title')}>
        <div className="ed-settings">
          <ThemePicker initial={preferences} />
          <TestSection date={date} state={state} takesDtz={takesDtz} />
          <StartPageChoice {...startPage} look="ds" />
          <section aria-labelledby="ed-account-title">
            <h3 className="ds-t-section" id="ed-account-title">{t('accountTitle')}</h3>
            <Link className="ed-quiet-link" href="/settings">{t('accountLink')}</Link>
          </section>
        </div>
      </Sheet>
    </div>
  )
}

function TestSection({ date, state, takesDtz }: Pick<Props, 'date' | 'state' | 'takesDtz'>) {
  const t = useTranslations('ExamLid')
  const [status, save, saving] = useActionState<LidSettingsState, FormData>(saveLidSettings, { status: 'idle' })
  const form = useRef<HTMLFormElement>(null)
  const dateId = useId()
  // React empties the form after an answer, back to these.
  const shown = status.status === 'invalid' ? status.values : { date: date ?? '', state: state ?? '' }
  useEffect(() => {
    if (status.status === 'invalid') form.current?.querySelector<HTMLElement>('input[name=lidDate]')?.focus()
  }, [status])
  return (
    <form action={save} className="ed-stack" noValidate ref={form}>
      <h3 className="ds-t-section">{t('settingsTitle')}</h3>
      {/* A date is not among the kinds of `Field`. */}
      <div className="ds-field">
        <label htmlFor={dateId}>{t('date')}</label>
        {takesDtz ? <p className="ds-field-hint" id={`${dateId}-hint`}>{t('dateHint')}</p> : null}
        <input
          aria-describedby={[takesDtz ? `${dateId}-hint` : null, status.status === 'invalid' ? `${dateId}-error` : null].filter(Boolean).join(' ') || undefined}
          aria-invalid={status.status === 'invalid' || undefined}
          className="ds-input"
          defaultValue={shown.date}
          id={dateId}
          name="lidDate"
          type="date"
        />
        {status.status === 'invalid' ? <p className="ds-field-error" id={`${dateId}-error`}>{t('invalid')}</p> : null}
      </div>
      <Field defaultValue={shown.state} key={shown.state} kind="select" label={t('state')} name="lidState">
        <option value="">{t('noStateChosen')}</option>
        {federalStateKeys.map((key) => <option key={key} lang="de" value={key}>{federalStates[key]}</option>)}
      </Field>
      <div className="ed-form-actions">
        <Button loading={saving} type="submit">{t(saving ? 'saving' : 'save')}</Button>
        <p className="ed-ok" role="status">{status.status === 'saved' && !saving ? t('saved') : ''}</p>
      </div>
    </form>
  )
}

/** Where the form stood on the overview: opens the sheet. */
export function OpenLidSettings() {
  const t = useTranslations('ExamLid')
  const [, set] = useSettings()
  return (
    <div className="ds-root bg-transparent">
      <Button onClick={() => set('open')} variant="secondary">{t('settingsTitle')}</Button>
    </div>
  )
}
