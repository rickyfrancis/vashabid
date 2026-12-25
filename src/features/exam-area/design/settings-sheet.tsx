'use client'

import { Minus, Plus, SlidersHorizontal } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActionState, useEffect, useId, useRef, useState, useTransition } from 'react'

import { Button, IconButton, Sheet, Switch } from '@/components/ds'
import { Link } from '@/features/i18n/navigation'
import { StartPageChoice, type StartPageChoiceProps } from '@/features/exams/start-page-choice'
import { ThemePicker } from '@/features/design/theme-picker'
import type { DesignPreferences } from '@/features/design/preferences'
import { useFirstMistake } from '../form-field'
import { DEFAULT_MINUTES_PER_DAY, MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from '../minutes'
import type { ExamProfileInput } from '../profile-input'
import { saveExamProfile, setWeeklyEmail, type ExamProfileFormState } from '../today-actions'
import { useSettings } from './settings-context'

const STEP = 5

/**
 * The settings of the exam area as a sheet over the page (#174): the look, the minutes a day, the exam date,
 * notifications and the account. The look is kept at once; the exam date and minutes are kept with "Save".
 */
export function SettingsSheet({ preferences, profile, startPage, weeklyEmail }: {
  startPage: Omit<StartPageChoiceProps, 'look'>
  preferences: DesignPreferences
  profile: ExamProfileInput
  weeklyEmail: null | { confirmed: boolean; on: boolean }
}) {
  const t = useTranslations('ExamHome.settings')
  const [state, set] = useSettings()
  const body = useRef<HTMLDivElement>(null)
  // Here and not in the form: this runs after the sheet has opened, which moves the keyboard itself.
  useEffect(() => {
    if (state === 'date') body.current?.querySelector<HTMLElement>('input[name=examDate]')?.focus()
  }, [state])
  return (
    <>
      <IconButton label={t('title')} onClick={() => set('open')}>
        <SlidersHorizontal aria-hidden="true" className="ds-icon" />
      </IconButton>
      <Sheet closeLabel={t('close')} doneLabel={t('done')} onClose={() => set('closed')} open={state !== 'closed'} title={t('title')}>
        <div className="ed-settings" ref={body}>
          <ThemePicker initial={preferences} />
          <ExamSection profile={profile} />
          <StartPageChoice {...startPage} look="ds" />
          {weeklyEmail ? <Notifications {...weeklyEmail} /> : null}
          <section aria-labelledby="ed-account-title">
            <h3 className="ds-t-section" id="ed-account-title">{t('accountTitle')}</h3>
            <Link className="ed-quiet-link" href="/settings">{t('accountLink')}</Link>
          </section>
        </div>
      </Sheet>
    </>
  )
}

function ExamSection({ profile }: { profile: ExamProfileInput }) {
  const t = useTranslations('ExamHome.settings')
  const today = useTranslations('ExamArea.today')
  const [state, save, saving] = useActionState<ExamProfileFormState, FormData>(saveExamProfile, { status: 'idle' })
  const refused = state.status === 'invalid' ? state : null
  const form = useFirstMistake(refused)
  // Left empty until it is changed: saving must not turn "usual" into a number the learner never chose.
  const [minutes, setMinutes] = useState<null | number>(profile.minutesPerDay)
  const shown = minutes ?? DEFAULT_MINUTES_PER_DAY
  const move = (by: number) => {
    setMinutes(Math.min(MAX_MINUTES_PER_DAY, Math.max(MIN_MINUTES_PER_DAY, shown + by)))
  }
  const dateId = useId()
  const errorId = useId()
  return (
    <form action={save} className="ed-stack" noValidate ref={form}>
      <h3 className="ds-t-section">{t('examTitle')}</h3>
      <div className="ds-field">
        <label htmlFor={dateId}>{today('examDate')}</label>
        <p className="ds-field-hint">{t('optional')}</p>
        <input aria-describedby={refused?.errors.examDate ? errorId : undefined} aria-invalid={refused?.errors.examDate || undefined} className="ds-input" defaultValue={refused?.values.examDate ?? profile.examDate ?? ''} id={dateId} name="examDate" type="date" />
        {refused?.errors.examDate ? <p className="ds-field-error" id={errorId}>{today('errorExamDate')}</p> : null}
      </div>
      <div className="ds-field">
        <span id={`${dateId}-minutes`}>{t('minutesPerDay')}</span>
        <div aria-labelledby={`${dateId}-minutes`} className="ed-stepper" role="group">
          <IconButton disabled={shown <= MIN_MINUTES_PER_DAY} label={t('minutesFewer')} onClick={() => move(-STEP)}><Minus aria-hidden="true" className="ds-icon" /></IconButton>
          <output aria-live="polite" className="ed-stepper-value">{t('minutesValue', { minutes: shown })}</output>
          <IconButton disabled={shown >= MAX_MINUTES_PER_DAY} label={t('minutesMore')} onClick={() => move(STEP)}><Plus aria-hidden="true" className="ds-icon" /></IconButton>
        </div>
        <p className="ds-field-hint">{t('usual', { minutes: DEFAULT_MINUTES_PER_DAY })}</p>
        {minutes === null ? null : <Button onClick={() => setMinutes(null)} variant="quiet">{t('useUsual')}</Button>}
        <input name="minutesPerDay" type="hidden" value={minutes === null ? '' : String(minutes)} />
        {refused?.errors.minutesPerDay ? <p className="ds-field-error">{today('errorMinutesPerDay', { max: MAX_MINUTES_PER_DAY, min: MIN_MINUTES_PER_DAY })}</p> : null}
      </div>
      <div className="ed-form-actions">
        <Button loading={saving} type="submit">{today(saving ? 'saving' : 'save')}</Button>
        <p className="ed-ok" role="status">{state.status === 'saved' && !saving ? today('saved') : ''}</p>
      </div>
    </form>
  )
}

/** The weekly email (#161): off until switched on, each change kept at once; only a confirmed address gets it. */
function Notifications({ confirmed, on }: { confirmed: boolean; on: boolean }) {
  const t = useTranslations('ExamHome.settings')
  const w = useTranslations('ExamArea.today.weeklyEmail')
  const [checked, setChecked] = useState(on)
  const [status, setStatus] = useState<'failed' | 'idle' | 'saved'>('idle')
  const [saving, startSaving] = useTransition()
  const change = (next: boolean) => {
    setChecked(next)
    startSaving(async () => {
      const saved = await setWeeklyEmail(next).then(() => true, () => false)
      if (!saved) setChecked(!next)
      setStatus(saved ? 'saved' : 'failed')
    })
  }
  return (
    <section aria-labelledby="ed-notifications-title" className="ed-stack">
      <h3 className="ds-t-section" id="ed-notifications-title">{t('notificationsTitle')}</h3>
      <Switch checked={checked} disabled={saving || !confirmed} label={w('label')} onCheckedChange={change} />
      <p className="ed-note">{w(confirmed ? 'hint' : 'confirmFirst')}</p>
      <p className="ed-note" role="status">{status === 'saved' ? w(checked ? 'on' : 'off') : status === 'failed' ? w('failed') : ''}</p>
    </section>
  )
}
