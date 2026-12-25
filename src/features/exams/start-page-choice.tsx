'use client'

import { useTranslations } from 'next-intl'
import { useId, useState, useTransition } from 'react'

import { Radio } from '@/components/ds'
import { exams, type ExamKey } from './registry'
import type { StartPage } from './start-page'
import { saveStartPage } from './start-page-actions'

export interface StartPageChoiceProps {
  /** The start page that counts now (`startPageOf`). */
  chosen: StartPage
  /** The exams the account may use (`examsOf`); without any there is nothing to choose. */
  granted: readonly ExamKey[]
  /** `ds` in the exam's settings sheet, `ui` on the pages of the older look. */
  look: 'ds' | 'ui'
}

/** Where signing in and the installed app lead (#213): the regular home or one of the account's exams, each change kept at once. */
export function StartPageChoice({ chosen, granted, look }: StartPageChoiceProps) {
  const t = useTranslations('StartPage')
  const [checked, setChecked] = useState(chosen)
  const [status, setStatus] = useState<'failed' | 'idle' | 'saved'>('idle')
  const [isSaving, startSaving] = useTransition()
  const name = useId()
  if (granted.length === 0) return null

  const change = (next: StartPage) => {
    const before = checked
    setChecked(next)
    startSaving(async () => {
      const saved = await saveStartPage(next).catch(() => false)
      if (!saved) setChecked(before)
      setStatus(saved ? 'saved' : 'failed')
    })
  }
  const ds = look === 'ds'
  return (
    <fieldset className={ds ? 'ed-stack' : 'space-y-1'} disabled={isSaving}>
      <legend className={ds ? 'ds-t-section' : 'font-semibold text-foreground'}>{t('legend')}</legend>
      <p className={ds ? 'ed-note' : 'text-sm text-muted'}>{t('hint')}</p>
      {(['home', ...granted] as const).map((value) => {
        const input = { checked: checked === value, name, onChange: () => change(value), value }
        const label = value === 'home' ? t('home') : <span lang="de">{exams[value].name}</span>
        return ds ? (
          <Radio {...input} key={value} label={label} />
        ) : (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground" key={value}>
            <input {...input} className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300" type="radio" />
            {label}
          </label>
        )
      })}
      <p className={ds ? 'ed-ok' : 'text-sm font-semibold'} role="status">{status === 'idle' || isSaving ? '' : t(status)}</p>
    </fieldset>
  )
}
