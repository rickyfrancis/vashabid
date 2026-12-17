'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button } from '@/components/ui'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { showPossibleAnswers } from './actions'
import type { SpeakingStage } from './run'
import { useArrival } from './use-arrival'

type Asked = 'failed' | 'loading' | 'signed-out' | null | string[]

/** What one could say, fetched only when somebody asks. Each step has its own, so it starts closed. */
export function PossibleAnswers({ stage, task }: { stage: SpeakingStage; task: number }) {
  const t = useTranslations('ExamSpeaking')
  const [asked, setAsked] = useState<Asked>(null)
  const [isHidden, setIsHidden] = useState(false)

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
        <Button autoFocus={isHidden} disabled={asked === 'loading'} onClick={ask} variant="ghost">{t('showAnswers')}</Button>
        {asked === 'failed' || asked === 'signed-out' ? (
          <p className="text-sm text-error dark:text-accent-300" role="alert">{t(asked === 'failed' ? 'answersFailed' : 'sessionEnded')}</p>
        ) : null}
      </div>
    )
  }
  return (
    <Answers
      lines={asked}
      onHide={() => {
        setIsHidden(true)
        setAsked(null)
      }}
    />
  )
}

function Answers({ lines, onHide }: { lines: string[]; onHide: () => void }) {
  const t = useTranslations('ExamSpeaking')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    // The buttons of the step and the navigation cover the bottom of the screen.
    <section aria-label={t('answersTitle')} className="scroll-mb-40 scroll-mt-4 rounded-2xl border border-dashed border-border-strong p-4">
      <h2 className="text-sm font-semibold text-muted outline-none" ref={heading} tabIndex={-1}>{t('answersTitle')}</h2>
      {lines.length > 0 ? (
        <div className="mt-2 space-y-3 text-lg leading-8" lang="de">
          {lines.map((line, index) => <p key={index}>{line}</p>)}
        </div>
      ) : (
        <p className="mt-2">{t('noAnswers')}</p>
      )}
      <Button className="mt-3" onClick={onHide} size="sm" variant="ghost">{t('hideAnswers')}</Button>
    </section>
  )
}
