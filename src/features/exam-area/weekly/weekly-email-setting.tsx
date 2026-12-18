'use client'

import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { setWeeklyEmail } from '../today-actions'

/** The weekly email (#161), off until the learner switches it on; each change is kept at once. */
export function WeeklyEmailSetting({ on }: { on: boolean }) {
  const t = useTranslations('ExamArea.today.weeklyEmail')
  const [checked, setChecked] = useState(on)
  const [status, setStatus] = useState<'failed' | 'idle' | 'saved'>('idle')
  const [isSaving, startSaving] = useTransition()
  const change = (next: boolean) => {
    setChecked(next)
    startSaving(async () => {
      const saved = await setWeeklyEmail(next).then(() => true, () => false)
      if (!saved) setChecked(!next)
      setStatus(saved ? 'saved' : 'failed')
    })
  }
  return (
    <div className="space-y-1 border-t border-border py-4">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground">
        <input checked={checked} className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300" disabled={isSaving} onChange={(event) => change(event.target.checked)} type="checkbox" />
        {t('label')}
      </label>
      <p className="text-sm text-muted">{t('hint')}</p>
      <p className="text-sm font-semibold" role="status">{status === 'saved' ? t(checked ? 'on' : 'off') : status === 'failed' ? t('failed') : ''}</p>
    </div>
  )
}
