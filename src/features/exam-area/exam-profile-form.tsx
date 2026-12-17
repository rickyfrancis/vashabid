'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input } from '@/components/ui'
import { DEFAULT_MINUTES_PER_DAY, MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from './minutes'
import type { ExamProfileInput } from './profile-input'
import { saveExamProfile, type ExamProfileFormState } from './today-actions'

/** Exam date, minutes a day and where to start. Open while there is no date, and after saving to say what came of it. */
export function ExamProfileForm({ profile }: { profile: ExamProfileInput }) {
  const t = useTranslations('ExamArea.today')
  const id = useId()
  const [state, save, saving] = useActionState<ExamProfileFormState, FormData>(saveExamProfile, { status: 'idle' })
  const refused = state.status === 'invalid' ? state : null
  // React empties the form after an answer, back to these.
  const shown = refused?.values ?? { examDate: profile.examDate ?? '', focus: profile.focus, minutesPerDay: String(profile.minutesPerDay ?? '') }

  return (
    <details className="rounded-2xl border border-border bg-surface-raised px-4" open={profile.examDate === null || state.status !== 'idle'}>
      <summary className="cursor-pointer py-4 font-semibold text-foreground">{t('settingsTitle')}</summary>
      <form action={save} className="space-y-4 pb-5" noValidate>
        <p className="text-sm text-muted">{t('optional')}</p>
        <div>
          <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={`${id}-date`}>{t('examDate')}</label>
          <Input
            aria-describedby={refused?.errors.examDate ? `${id}-date-error` : undefined}
            aria-invalid={refused?.errors.examDate}
            defaultValue={shown.examDate}
            id={`${id}-date`}
            name="examDate"
            type="date"
          />
          {refused?.errors.examDate ? <p className="mt-1 text-sm font-medium text-error dark:text-accent-300" id={`${id}-date-error`}>{t('errorExamDate')}</p> : null}
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={`${id}-minutes`}>{t('minutesPerDay')}</label>
          {/* Not a number field: a browser sends its mistakes as nothing, which would count as left empty. */}
          <Input
            aria-describedby={`${id}-minutes-hint${refused?.errors.minutesPerDay ? ` ${id}-minutes-error` : ''}`}
            aria-invalid={refused?.errors.minutesPerDay}
            defaultValue={shown.minutesPerDay}
            id={`${id}-minutes`}
            inputMode="numeric"
            name="minutesPerDay"
          />
          <p className="mt-1 text-sm text-muted" id={`${id}-minutes-hint`}>{t('minutesHint', { minutes: DEFAULT_MINUTES_PER_DAY })}</p>
          {refused?.errors.minutesPerDay ? (
            <p className="mt-1 text-sm font-medium text-error dark:text-accent-300" id={`${id}-minutes-error`}>
              {t('errorMinutesPerDay', { max: MAX_MINUTES_PER_DAY, min: MIN_MINUTES_PER_DAY })}
            </p>
          ) : null}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground">
          <input className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300" defaultChecked={shown.focus} name="focus" type="checkbox" />
          {t('focus')}
        </label>
        <div className="flex items-center gap-4">
          <Button disabled={saving} type="submit">{t(saving ? 'saving' : 'save')}</Button>
          <p className="text-sm font-semibold text-success" role="status">{state.status === 'saved' && !saving ? t('saved') : ''}</p>
        </div>
      </form>
    </details>
  )
}
