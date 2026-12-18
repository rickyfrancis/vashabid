'use client'

import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { Button } from '@/components/ui'
import { saveDayPhrases } from './actions'
import { MOST_PHRASES, type DayPhrase } from './phrases-constants'

/** Choosing the phrases to read before the exam (#161), from all of the learner's phrase cards. */
export function DayPhrasesForm({ all, chosen }: { all: readonly DayPhrase[]; chosen: readonly DayPhrase[] }) {
  const t = useTranslations('ExamArea.day')
  const [selected, setSelected] = useState(() => new Set(chosen.map(({ id }) => id)))
  const [status, setStatus] = useState<'failed' | 'idle' | 'saved' | 'too-many'>('idle')
  const [isSaving, startSaving] = useTransition()
  const toggle = (id: number) => {
    setStatus('idle')
    setSelected((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const save = () => {
    const ids = all.filter(({ id }) => selected.has(id)).map(({ id }) => id)
    if (ids.length > MOST_PHRASES) return setStatus('too-many')
    startSaving(async () => setStatus((await saveDayPhrases(ids).catch(() => false)) ? 'saved' : 'failed'))
  }
  return (
    <details className="print:hidden">
      <summary className="cursor-pointer py-2 font-semibold text-brand-700 dark:text-brand-300">{t('choose')}</summary>
      <fieldset className="mt-2 space-y-2">
        <legend className="sr-only">{t('choose')}</legend>
        <p className="text-sm text-muted">{t('chooseHint', { max: MOST_PHRASES })}</p>
        <ul className="max-h-96 space-y-1 overflow-y-auto">
          {all.map(({ english, german, id }) => (
            <li key={id}>
              <label className="flex min-h-11 items-start gap-3 py-1">
                <input checked={selected.has(id)} className="mt-1 size-5" onChange={() => toggle(id)} type="checkbox" />
                <span>
                  <span className="font-semibold text-foreground" lang="de">{german}</span> <span className="text-sm text-muted" lang="en">{english}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={isSaving} onClick={save} type="button">{isSaving ? t('saving') : t('save')}</Button>
          <p aria-live="polite" className="text-sm">
            {status === 'saved' ? t('saved') : status === 'failed' ? t('failed') : status === 'too-many' ? t('tooMany', { max: MOST_PHRASES }) : null}
          </p>
        </div>
      </fieldset>
    </details>
  )
}
