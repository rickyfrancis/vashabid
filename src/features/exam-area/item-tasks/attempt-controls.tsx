'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { clockOf } from './clock'
import type { AttemptMode } from './rules'
import type { Ending, Sending } from './use-attempt'


const sendingTexts = { failed: 'notSaved', saved: 'saved', saving: 'saving' } as const
/** Why the server takes nothing at the moment. The page keeps what is on it and goes on asking; after the end, for the result. */
export const refusalTexts = { gone: 'gone', 'signed-out': 'sessionEnded', 'switched-off': 'switchedOff' } as const
export const refusalTextsAfterTheEnd = { gone: 'timeOverGone', 'signed-out': 'timeOverSignedOut', 'switched-off': 'timeOverSwitchedOff' } as const

/** Why the server takes nothing at the moment, if that is so. */
export const refusalOf = (sending: Sending) => (sending in refusalTexts ? (sending as keyof typeof refusalTexts) : null)

/**
 * Handing in with items left empty asks first. The button that was pressed is gone then: the focus goes to the question,
 * and to the button again after a "no". Where the question goes because the last item was answered, the focus stays there.
 */
export function useEndQuestion({ always = false, answered, isTimeUp, total }: { always?: boolean; answered: number; isTimeUp: boolean; total: number }) {
  const [isAsking, setIsAsking] = useState(false)
  const missing = total - answered
  const question = useRef<HTMLParagraphElement & HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const asksAboutMissing = isAsking && (always || missing > 0) && !isTimeUp
  const hasPressed = useRef(false)

  useEffect(() => {
    if (!hasPressed.current) return
    hasPressed.current = false
    if (asksAboutMissing) question.current?.focus()
    else button.current?.focus()
  }, [asksAboutMissing])
  if (isAsking && missing === 0 && !always) setIsAsking(false)

  function ask(asks: boolean) {
    hasPressed.current = true
    setIsAsking(asks)
  }
  return { ask, asksAboutMissing, button, missing, question }
}

export function AttemptClock({ left }: { left: number }) {
  const t = useTranslations('ExamItems')
  return (
    <>
      <div aria-label={t('timeLeft')} className="rounded-lg border border-border-strong bg-surface px-2 text-2xl font-semibold tabular-nums text-foreground" role="timer">
        {clockOf(left)}
      </div>
      <p className="sr-only" role="status">{left > 0 && left <= 60_000 ? t('lastMinute') : ''}</p>
    </>
  )
}

/** Below the items: how far one is, whether the answers are kept, and the way to the result. */
export function EndAttempt({ answered, ending, isTimeUp, mayBeLate, mode, onEnd, sending, total }: {
  answered: number
  ending: Ending
  isTimeUp: boolean
  /** Once nothing is taken any more: how many answers the server has not confirmed. */
  mayBeLate: null | number
  mode: AttemptMode
  onEnd: () => void
  sending: Sending
  total: number
}) {
  const t = useTranslations('ExamItems')
  const isExam = mode === 'exam'
  const isRunning = ending === 'running'
  const refusal = refusalOf(sending)
  const { ask, asksAboutMissing, button, missing, question } = useEndQuestion({ answered, isTimeUp, total })

  const late = mayBeLate ? <p>{t('mayBeLate', { count: mayBeLate })}</p> : null

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="font-semibold text-foreground">{t('answered', { answered, total })}</p>
        {/* Once the time is up, nothing is sent again. */}
        <p className={sending === 'failed' ? 'text-sm font-semibold text-error dark:text-accent-300' : 'text-sm text-muted'} role="status">
          {refusal || isTimeUp ? '' : t(sendingTexts[sending as keyof typeof sendingTexts])}
        </p>
      </div>
      {refusal ? (
        <div className="space-y-2" role="alert">
          <p className="font-semibold text-error dark:text-accent-300">{t((isTimeUp ? refusalTextsAfterTheEnd : refusalTexts)[refusal])}</p>
          {late}
          {refusal === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
      ) : null}
      {isTimeUp ? (
        refusal ? null : (
          <div className="space-y-2 font-semibold text-foreground" role="alert">
            <p>{t(mayBeLate === null ? 'timeOver' : 'timeOverWaiting')}</p>
            {late}
          </div>
        )
      ) : asksAboutMissing ? (
        <div className="space-y-3">
          <p className="font-semibold text-foreground focus:outline-none" ref={question} tabIndex={-1}>{t(isExam ? 'missingHandIn' : 'missingCheck', { count: missing })}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={isRunning} onClick={onEnd} size="lg">{t(isExam ? 'yesHandIn' : 'yesCheck')}</Button>
            <Button onClick={() => ask(false)} size="lg" variant="secondary">{t('no')}</Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" disabled={isRunning} onClick={() => (missing > 0 ? ask(true) : onEnd())} ref={button} size="lg">
          {isRunning ? t(isExam ? 'handingIn' : 'checking') : t(isExam ? 'handIn' : 'check')}
        </Button>
      )}
      {ending === 'failed' && !isTimeUp ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('endFailed')}</p> : null}
    </div>
  )
}
