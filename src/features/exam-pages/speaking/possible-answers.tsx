'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { showPossibleAnswers } from './actions'
import type { SpeakingStage } from './run'

type Asked = 'failed' | 'loading' | 'signed-out' | null | string[]

/** What one could say, fetched only when somebody asks. Each step has its own, so it starts closed. */
export function PossibleAnswers({ stage, task }: { stage: SpeakingStage; task: number }) {
  const t = useTranslations('ExamSpeaking')
  const [asked, setAsked] = useState<Asked>(null)

  async function ask() {
    setAsked('loading')
    try {
      setAsked((await showPossibleAnswers(task, stage)) ?? 'failed')
    } catch (error) {
      setAsked(isSessionEnded(error) ? 'signed-out' : 'failed')
    }
  }

  if (!Array.isArray(asked)) {
    return (
      <div className="space-y-2">
        <Button disabled={asked === 'loading'} onClick={ask} variant="ghost">{t('showAnswers')}</Button>
        {asked === 'failed' || asked === 'signed-out' ? (
          <p className="text-sm text-error dark:text-accent-300" role="alert">{t(asked === 'failed' ? 'answersFailed' : 'sessionEnded')}</p>
        ) : null}
      </div>
    )
  }
  return (
    <section aria-label={t('answersTitle')} className="rounded-2xl border border-dashed border-border-strong p-4">
      <h2 className="text-sm font-semibold text-muted">{t('answersTitle')}</h2>
      {asked.length > 0 ? (
        <div className="mt-2 space-y-3 text-lg leading-8" lang="de">
          {asked.map((line, index) => <p key={index}>{line}</p>)}
        </div>
      ) : (
        <p className="mt-2">{t('noAnswers')}</p>
      )}
      <Button className="mt-3" onClick={() => setAsked(null)} size="sm" variant="ghost">{t('hideAnswers')}</Button>
    </section>
  )
}
