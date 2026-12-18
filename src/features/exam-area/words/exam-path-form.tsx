'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button } from '@/components/ui'
import { setExamPath, type ExamPathFormState } from './actions'

/** The exam profile's "Learn new words from the exam word list" (#145), off unless chosen. */
export function ExamPathForm({ examPath }: { examPath: boolean }) {
  const t = useTranslations('ExamArea.words')
  const [state, save, saving] = useActionState<ExamPathFormState, FormData>(setExamPath, { status: 'idle' })

  return (
    <section aria-labelledby="exam-path-title" className="rounded-2xl border border-border bg-surface-raised p-4">
      <h2 className="font-display text-xl font-semibold text-foreground" id="exam-path-title">
        {t('pathTitle')}
      </h2>
      <form action={save} className="mt-3 space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold text-foreground">
          <input
            aria-describedby="exam-path-hint"
            className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300"
            defaultChecked={examPath}
            name="examPath"
            type="checkbox"
          />
          {t('pathLabel')}
        </label>
        <p className="text-sm leading-6 text-muted" id="exam-path-hint">
          {t('pathHint')}
        </p>
        <div className="flex items-center gap-4">
          <Button disabled={saving} type="submit">
            {t(saving ? 'saving' : 'save')}
          </Button>
          <p className="text-sm font-semibold" role="status">
            {!saving && state.status === 'saved' ? <span className="text-success">{t('saved')}</span> : null}
            {!saving && state.status === 'failed' ? <span className="text-foreground">{t('saveFailed')}</span> : null}
          </p>
        </div>
      </form>
    </section>
  )
}
