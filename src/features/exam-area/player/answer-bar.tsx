'use client'

import { useTranslations } from 'next-intl'

import { buttonClass } from '@/components/ds'
import { SaveState } from '@/components/player/save-state'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { refusalOf, refusalTexts, refusalTextsAfterTheEnd, useEndQuestion } from '../item-tasks/attempt-controls'
import type { AttemptMode } from '../item-tasks/rules'
import type { Ending, Sending } from '../item-tasks/use-attempt'

const states = { failed: 'unsent', saved: 'saved', saving: 'saving' } as const

/** Whether the answers are kept, for the player's bar. Nothing once nothing is sent any more, or the server refuses. */
export function AttemptSaveState({ isTimeUp, sending }: { isTimeUp: boolean; sending: Sending }) {
  return <SaveState state={isTimeUp || refusalOf(sending) ? null : states[sending as keyof typeof states]} />
}

/** The answer bar: how far one is, what went wrong, and the way to the result (the rules of `EndAttempt`). */
export function AnswerBar({ answered, ending, isTimeUp, mayBeLate, mode, onEnd, sending, total }: {
  answered: number
  ending: Ending
  isTimeUp: boolean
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
    <div className="ds-pl-end">
      {refusal ? (
        <div className="ds-pl-alert" role="alert">
          <p>{t((isTimeUp ? refusalTextsAfterTheEnd : refusalTexts)[refusal])}</p>
          {late}
          {refusal === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
      ) : null}
      {sending === 'failed' && !isTimeUp ? <p className="ds-pl-alert">{t('notSaved')}</p> : null}
      {ending === 'failed' && !isTimeUp ? <p className="ds-pl-alert" role="alert">{t('endFailed')}</p> : null}
      {isTimeUp ? (
        refusal ? null : (
          <div className="ds-pl-alert" role="alert">
            <p>{t(mayBeLate === null ? 'timeOver' : 'timeOverWaiting')}</p>
            {late}
          </div>
        )
      ) : asksAboutMissing ? (
        <div className="ds-pl-ask">
          <p ref={question} tabIndex={-1}>{t(isExam ? 'missingHandIn' : 'missingCheck', { count: missing })}</p>
          <div>
            <button className={buttonClass({ size: 'lg' })} disabled={isRunning} onClick={onEnd} type="button">{t(isExam ? 'yesHandIn' : 'yesCheck')}</button>
            <button className={buttonClass({ size: 'lg', variant: 'secondary' })} onClick={() => ask(false)} type="button">{t('no')}</button>
          </div>
        </div>
      ) : null}
      <div className="ds-pl-end-row">
        <p className="ds-pl-answered">{t('answered', { answered, total })}</p>
        {isTimeUp || asksAboutMissing ? null : (
          <button className={buttonClass({ size: 'lg' })} disabled={isRunning} onClick={() => (missing > 0 ? ask(true) : onEnd())} ref={button} type="button">
            {isRunning ? t(isExam ? 'handingIn' : 'checking') : t(isExam ? 'handIn' : 'check')}
          </button>
        )}
      </div>
    </div>
  )
}
