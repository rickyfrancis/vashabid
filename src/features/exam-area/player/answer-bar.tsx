'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { buttonClass } from '@/components/ds'
import { SaveState } from '@/components/player/save-state'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { refusalOf, refusalTexts, refusalTextsAfterTheEnd, useEndQuestion } from '../item-tasks/attempt-controls'
import type { AttemptMode } from '../item-tasks/rules'
import type { Ending, Sending } from '../item-tasks/use-attempt'

const states = { failed: 'unsent', saved: 'saved', saving: 'saving' } as const

/**
 * Whether the answers are kept, for the player's bar. Nothing before the first answer is sent, and nothing once nothing
 * is sent any more or the server refuses.
 */
export function AttemptSaveState({ isTimeUp, sending }: { isTimeUp: boolean; sending: Sending }) {
  const [hasSent, setHasSent] = useState(false)
  if (!hasSent && sending !== 'saved') setHasSent(true)
  return <SaveState state={!hasSent || isTimeUp || refusalOf(sending) ? null : states[sending as keyof typeof states]} />
}

/**
 * The answer bar: how far one is, what went wrong, and the way to the result. The button is always under the thumb here,
 * so under exam conditions it asks once before handing in; practice asks only about missing answers.
 */
export function AnswerBar({ answered, ending, isBarTelling, isTimeUp, mayBeLate, mode, notice, onEnd, sending, total, what = 'part' }: {
  answered: number
  ending: Ending
  /** The bar above says that an answer was not sent: the line here is then only seen. */
  isBarTelling?: boolean
  isTimeUp: boolean
  mayBeLate: null | number
  mode: AttemptMode
  /** What must not be out of sight, as that the recording waits for a press. */
  notice?: ReactNode
  onEnd: () => void
  sending: Sending
  total: number
  /** What is handed in, for the question before it: "Leben in Deutschland" has one test and no parts. */
  what?: 'part' | 'test'
}) {
  const t = useTranslations('ExamItems')
  const isExam = mode === 'exam'
  const isRunning = ending === 'running'
  const refusal = refusalOf(sending)
  const { ask, asksAboutMissing, button, missing, question } = useEndQuestion({ always: isExam, answered, isTimeUp, total })
  const late = mayBeLate ? <p>{t('mayBeLate', { count: mayBeLate })}</p> : null

  // Time that runs out takes the open question away, and with it the focus: it goes to what says so, until the result comes.
  const over = useRef<HTMLDivElement>(null)
  const wasAsking = useRef(false)
  useEffect(() => {
    if (wasAsking.current && isTimeUp) over.current?.focus()
    wasAsking.current = asksAboutMissing
  }, [asksAboutMissing, isTimeUp])

  return (
    <div className="ds-pl-end">
      {refusal ? (
        <div className="ds-pl-alert" role="alert">
          <p>{t((isTimeUp ? refusalTextsAfterTheEnd : refusalTexts)[refusal])}</p>
          {late}
          {refusal === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
      ) : null}
      {notice ? <p className="ds-pl-alert">{notice}</p> : null}
      {isBarTelling ? (
        sending === 'failed' && !isTimeUp ? <p className="ds-pl-alert">{t('notSaved')}</p> : null
      ) : (
        <p className={sending === 'failed' && !isTimeUp ? 'ds-pl-alert' : 'ds-sr-only'} role="status">{sending === 'failed' && !isTimeUp ? t('notSaved') : ''}</p>
      )}
      {ending === 'failed' && !isTimeUp ? <p className="ds-pl-alert" role="alert">{t('endFailed')}</p> : null}
      {isTimeUp ? (
        refusal ? null : (
          <div className="ds-pl-alert" ref={over} role="alert" tabIndex={-1}>
            <p>{t(mayBeLate === null ? 'timeOver' : 'timeOverWaiting')}</p>
            {late}
          </div>
        )
      ) : asksAboutMissing ? (
        <div className="ds-pl-ask">
          {isExam ? (
            <div ref={question} tabIndex={-1}>
              {missing > 0 ? <p>{t('noAnswerYet', { count: missing })}</p> : null}
              <p>{t(what === 'test' ? 'handInSureTest' : 'handInSure')}</p>
            </div>
          ) : (
            <p ref={question} tabIndex={-1}>{t('missingCheck', { count: missing })}</p>
          )}
          <div>
            <button className={buttonClass({ size: 'lg' })} disabled={isRunning} onClick={onEnd} type="button">{isRunning ? t(isExam ? 'handingIn' : 'checking') : t(isExam ? 'handIn' : 'yesCheck')}</button>
            <button className={buttonClass({ size: 'lg', variant: 'secondary' })} onClick={() => ask(false)} type="button">{t(isExam ? 'keepWorking' : 'no')}</button>
          </div>
        </div>
      ) : null}
      <div className="ds-pl-end-row">
        <p className="ds-pl-answered">{t('answered', { answered, total })}</p>
        {isTimeUp || asksAboutMissing ? null : (
          <button className={buttonClass({ size: 'lg' })} disabled={isRunning} onClick={() => (isExam || missing > 0 ? ask(true) : onEnd())} ref={button} type="button">
            {isRunning ? t(isExam ? 'handingIn' : 'checking') : t(isExam ? 'handIn' : 'check')}
          </button>
        )}
      </div>
    </div>
  )
}
