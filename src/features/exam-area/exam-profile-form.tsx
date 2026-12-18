'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { FormField, useFirstMistake } from './form-field'
import { DEFAULT_MINUTES_PER_DAY, MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from './minutes'
import type { ExamProfileInput } from './profile-input'
import { saveExamProfile, type ExamProfileFormState } from './today-actions'
import { WeeklyEmailSetting } from './weekly/weekly-email-setting'

/** Exam date, minutes a day and where to start. Open while there is no date, and after saving to say what came of it. */
export function ExamProfileForm({ profile, weeklyEmail = null }: {
  profile: ExamProfileInput
  /** The weekly email (#161); null where the site sends no email. */
  weeklyEmail?: null | { confirmed: boolean; on: boolean }
}) {
  const t = useTranslations('ExamArea.today')
  const [state, save, saving] = useActionState<ExamProfileFormState, FormData>(saveExamProfile, { status: 'idle' })
  const refused = state.status === 'invalid' ? state : null
  const form = useFirstMistake(refused)
  // React empties the form after an answer, back to these.
  const shown = refused?.values ?? { examDate: profile.examDate ?? '', focus: profile.focus, minutesPerDay: String(profile.minutesPerDay ?? '') }

  return (
    <details className="rounded-2xl border border-border bg-surface-raised px-4" open={profile.examDate === null || state.status !== 'idle'}>
      <summary className="cursor-pointer py-4 font-semibold text-foreground">{t('settingsTitle')}</summary>
      <form action={save} className="space-y-4 pb-5" noValidate ref={form}>
        <p className="text-sm text-muted">{t('optional')}</p>
        <FormField defaultValue={shown.examDate} error={refused?.errors.examDate && t('errorExamDate')} label={t('examDate')} name="examDate" type="date" />
        {/* Not a number field: a browser sends its mistakes as nothing, which would count as left empty. */}
        <FormField
          defaultValue={shown.minutesPerDay}
          error={refused?.errors.minutesPerDay && t('errorMinutesPerDay', { max: MAX_MINUTES_PER_DAY, min: MIN_MINUTES_PER_DAY })}
          hint={t('minutesHint', { minutes: DEFAULT_MINUTES_PER_DAY })}
          inputMode="numeric"
          label={t('minutesPerDay')}
          name="minutesPerDay"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground">
          <input className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300" defaultChecked={shown.focus} name="focus" type="checkbox" />
          {t('focus')}
        </label>
        <div className="flex items-center gap-4">
          <Button disabled={saving} type="submit">{t(saving ? 'saving' : 'save')}</Button>
          <p className="text-sm font-semibold text-success" role="status">{state.status === 'saved' && !saving ? t('saved') : ''}</p>
        </div>
      </form>
      {weeklyEmail === null ? null : <WeeklyEmailSetting {...weeklyEmail} />}
    </details>
  )
}
