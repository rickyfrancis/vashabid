'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { PlayerProgress } from '@/components/player/player-frame'
import { ResultHeader } from '@/components/player/result-header'
import { InAnswerBar, InBar, useInPlayer } from '@/components/player/task-player'
import { buttonStyles } from '@/components/ui'
import type { LidAnswer } from '@/features/exam/lid'
import { useRouter } from '@/features/i18n/navigation'
import { askServer } from '../item-tasks/ask-server'
import { OriginLink } from '../origin-link'
import { AttemptClock, EndAttempt } from '../item-tasks/attempt-controls'
import type { AttemptReply } from '../item-tasks/types'
import { AnswerBar, AttemptSaveState } from '../player/answer-bar'
import { TaskClock } from '../player/clock'
import { useAttempt } from '../item-tasks/use-attempt'
import { CheckedAnswer, LidQuestionField } from './question-field'
import type { FinishedLidTest } from './routes.server'
import { linesFor } from './rules'
import type { LidTestView } from './service'
import { examPath } from '@/features/exams/paths'

type Open = Extract<LidTestView, { kind: 'open' }>

/**
 * A test "Leben in Deutschland" as the real one (#152): all its questions on one page under the clock the server holds,
 * handed in by the learner or by the end of the time. Only then the score, with every wrong answer and the right one.
 */
export function LidTestScreen({ test }: { test: LidTestView }) {
  const [result, setResult] = useState<FinishedLidTest | null>(null)
  const shown = result ?? test
  return shown.kind === 'open' ? <OpenTest onResult={setResult} test={shown} /> : <FinishedTest hasJustEnded={result !== null} test={shown} />
}

function OpenTest({ onResult, test }: { onResult: (result: FinishedLidTest) => void; test: Open }) {
  const t = useTranslations('ExamLid')
  const locale = useLocale()
  const router = useRouter()
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<FinishedLidTest>({
    ask: (changes, isEnd, signal) =>
      askServer<AttemptReply<FinishedLidTest>>(
        `/${locale}${examPath('lid', 'test', test.id, 'answers')}`,
        { body: JSON.stringify({ answers: changes, end: isEnd }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
        signal,
      ),
    kept: test,
    msLeft: test.msLeft,
    onResult,
    onTimed: () => router.refresh(),
  })
  const isLocked = isTimeUp || ending === 'running'
  const inPlayer = useInPlayer()
  const answered = test.questions.filter((_, index) => answers[index]).length
  const total = test.questions.length
  const ending_ = { answered, ending, isTimeUp, mayBeLate, mode: 'exam' as const, onEnd: end, sending, total }
  const items = useTranslations('ExamItems')

  return (
    <div className="space-y-4">
      {inPlayer ? (
        <>
          <InBar>
            <AttemptSaveState isTimeUp={isTimeUp} sending={sending} />
            {left === null ? null : <TaskClock left={left} />}
            <PlayerProgress done={answered} label={items('answered', { answered, total })} total={total} />
          </InBar>
          <p className="text-sm text-muted">{t('awayHint')}</p>
        </>
      ) : (
        <div className="sticky top-0 z-10 -mx-1 flex items-center justify-between gap-3 bg-background/95 px-1 py-2">
          <p className="text-sm text-muted">{t('awayHint')}</p>
          {left === null ? null : <AttemptClock left={left} />}
        </div>
      )}
      <ol className="space-y-4">
        {test.questions.map((question, index) => (
          <li key={question.id}>
            <LidQuestionField
              answer={(answers[index] as LidAnswer | null | undefined) ?? null}
              disabled={isLocked}
              number={index + 1}
              onAnswer={(given) => answer(index, given)}
              question={question}
            />
          </li>
        ))}
      </ol>
      <InAnswerBar>{inPlayer ? <AnswerBar {...ending_} isBarTelling what="test" /> : <EndAttempt {...ending_} />}</InAnswerBar>
    </div>
  )
}

function FinishedTest({ hasJustEnded, test }: { hasJustEnded: boolean; test: FinishedLidTest }) {
  const t = useTranslations('ExamLid')
  const items = useTranslations('ExamItems')
  const heading = useRef<HTMLHeadingElement>(null)
  const inPlayer = useInPlayer()
  const { right, total, passed, naturalisation } = test.score
  const lines = linesFor(total)
  const wrong = test.checked.map((checked, index) => ({ checked, number: index + 1 })).filter(({ checked }) => !checked.isRight)

  useEffect(() => {
    if (hasJustEnded) heading.current?.focus()
  }, [hasJustEnded])

  return (
    <div className="space-y-5">
      {(() => {
        const title = t('testScore', { right, total })
        const said = (
          <>
            {test.timeUp ? <p>{items('timeUp')}</p> : null}
            <p className={passed ? 'font-semibold text-success' : 'font-semibold text-error dark:text-accent-300'}>
              {t(passed ? 'resultPassed' : 'resultNotPassed', { pass: lines.pass })}
            </p>
            <p className={naturalisation ? 'font-semibold text-success' : 'font-semibold text-muted'}>
              {t(naturalisation ? 'resultNaturalisation' : 'resultNoNaturalisation', { naturalisation: lines.naturalisation })}
            </p>
          </>
        )
        return inPlayer ? (
          <ResultHeader headingRef={heading} right={right} title={title} total={total}>{said}</ResultHeader>
        ) : (
          <div className="space-y-1 leading-7">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground focus:outline-none" ref={heading} tabIndex={-1}>{title}</h2>
            {said}
          </div>
        )
      })()}
      <section aria-labelledby="lid-wrong-title" className="space-y-3">
        <h3 className="font-display text-xl font-semibold text-foreground" id="lid-wrong-title">{t('wrongTitle')}</h3>
        {wrong.length === 0 ? <p>{t('allRight')}</p> : null}
        <ol className="space-y-4">
          {wrong.map(({ checked, number }) => (
            <li className="space-y-2" key={checked.question.id}>
              <LidQuestionField answer={checked.given} checked={checked} disabled number={number} onAnswer={() => {}} question={checked.question} />
              <CheckedAnswer checked={checked} question={checked.question} />
            </li>
          ))}
        </ol>
      </section>
      <OriginLink className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('lid')}>{t('back')}</OriginLink>
    </div>
  )
}
