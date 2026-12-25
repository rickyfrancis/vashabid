'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button, Input } from '@/components/ui'
import { examPath } from '@/features/exams/paths'

/**
 * The letter of a mock as a file for a person to rate (#151): the task, the letter and an empty rating sheet. The grade
 * by AI goes in only when ticked, and a name only when typed here; neither leaves this page otherwise.
 */
export function LetterToRate({ hasGrade, mock }: { hasGrade: boolean; mock: number }) {
  const t = useTranslations('ExamMock.rate')
  const locale = useLocale()
  const nameId = useId()
  const [name, setName] = useState('')
  const [withGrade, setWithGrade] = useState(false)
  const [state, setState] = useState<'busy' | 'failed' | 'idle'>('idle')

  async function download() {
    setState('busy')
    try {
      const response = await fetch(`/${locale}${examPath('dtz-b1', 'mock', mock, 'letter-to-rate')}`, {
        body: JSON.stringify({ grade: withGrade, name: name.trim() || null }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      if (!response.ok) throw new Error(`Answered with ${response.status}`)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'letter-to-rate.html'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  return (
    <section aria-labelledby="rate-title" className="space-y-3 rounded-2xl border border-border p-4">
      <h2 className="text-lg font-semibold text-foreground" id="rate-title">{t('title')}</h2>
      <p className="leading-7 text-muted">{t('intro')}</p>
      <div className="space-y-1">
        <label className="font-semibold text-foreground" htmlFor={nameId}>{t('name')}</label>
        <Input autoComplete="off" id={nameId} maxLength={100} onChange={(event) => setName(event.target.value)} value={name} />
      </div>
      {hasGrade ? (
        <label className="flex min-h-11 items-center gap-3">
          <input checked={withGrade} className="size-5 accent-brand-700 dark:accent-brand-300" onChange={(event) => setWithGrade(event.target.checked)} type="checkbox" />
          {t('withGrade')}
        </label>
      ) : null}
      <Button disabled={state === 'busy'} onClick={() => void download()} variant="secondary">{t(state === 'busy' ? 'downloading' : 'download')}</Button>
      {state === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
    </section>
  )
}
