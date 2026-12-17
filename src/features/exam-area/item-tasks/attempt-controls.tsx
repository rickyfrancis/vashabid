'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import type { AttemptMode } from './rules'
import type { Ending, Sending } from './use-attempt'

/** `1:05`, the second that has begun counted whole. */
export function clockOf(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

const sendingTexts = { failed: 'notSaved', saved: 'saved', saving: 'saving' } as const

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
export function EndAttempt({ answered, ending, isTimeUp, mode, onEnd, sending, total }: {
  answered: number
  ending: Ending
  isTimeUp: boolean
  mode: AttemptMode
  onEnd: () => void
  sending: Sending
  total: number
}) {
  const t = useTranslations('ExamItems')
  const [isAsking, setIsAsking] = useState(false)
  const isExam = mode === 'exam'
  const isRunning = ending === 'running'
  const missing = total - answered
  const signedOut = sending === 'signed-out' || ending === 'signed-out'

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="font-semibold text-foreground">{t('answered', { answered, total })}</p>
        <p className={sending === 'failed' ? 'text-sm font-semibold text-error dark:text-accent-300' : 'text-sm text-muted'} role="status">
          {sending === 'signed-out' ? '' : t(sendingTexts[sending])}
        </p>
      </div>
      {signedOut ? (
        <div className="space-y-2" role="alert">
          <p className="font-semibold text-error dark:text-accent-300">{t('sessionEnded')}</p>
          <SignInInNewTab />
        </div>
      ) : null}
      {isTimeUp ? (
        <p className="font-semibold text-foreground" role="alert">{t('timeOver')}</p>
      ) : isAsking && missing > 0 ? (
        <div className="space-y-3">
          <p className="font-semibold text-foreground" role="status">{t(isExam ? 'missingHandIn' : 'missingCheck', { count: missing })}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={isRunning} onClick={onEnd} size="lg">{t(isExam ? 'yesHandIn' : 'yesCheck')}</Button>
            <Button onClick={() => setIsAsking(false)} size="lg" variant="secondary">{t('no')}</Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" disabled={isRunning} onClick={() => (missing > 0 ? setIsAsking(true) : onEnd())} size="lg">
          {isRunning ? t(isExam ? 'handingIn' : 'checking') : t(isExam ? 'handIn' : 'check')}
        </Button>
      )}
      {ending === 'failed' && !isTimeUp ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('endFailed')}</p> : null}
    </div>
  )
}
