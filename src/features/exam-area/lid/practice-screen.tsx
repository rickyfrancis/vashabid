'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { PlayerProgress } from '@/components/player/player-frame'
import { ResultHeader } from '@/components/player/result-header'
import { InAnswerBar, InBar, useInPlayer } from '@/components/player/task-player'
import { Button, buttonStyles } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import type { LidAnswer } from '@/features/exam/lid'
import { askServer } from '../item-tasks/ask-server'
import { keptFrom } from '../origin'
import { OriginLink, useOrigin } from '../origin-link'
import { CheckedAnswer, LidQuestionField } from './question-field'
import type { LidAnswerReply } from './routes.server'
import type { QuestionCardView } from './service'
import type { CheckedQuestion, QuestionView } from './types'
import { examPath } from '@/features/exams/paths'

type Practice = { cards: QuestionCardView[]; kind: 'cards' } | { kind: 'quiz'; questions: QuestionView[]; topic?: string }
type Problem = 'checkFailed' | 'duringTest' | 'gone' | 'notSaved' | 'signedOut' | 'switchedOff'

const problemOf = (reply: LidAnswerReply | { kind: 'signed-out' }, failed: Problem): Problem =>
  reply.kind === 'signed-out'
    ? 'signedOut'
    : reply.kind === 'switched-off'
      ? 'switchedOff'
      : reply.kind === 'gone'
        ? 'gone'
        : reply.kind === 'during-test'
          ? 'duringTest'
          : failed

/**
 * Question cards or a quiz by topic "Leben in Deutschland" (#152): one question at a time, checked on the server, then
 * the right answer and why. A card is rated with "Next", or "I know this" after a right answer at the first time; it goes
 * on only once the server has kept that, so no answer is lost on a poor connection. Nothing of a quiz is kept.
 */
export function LidPractice(practice: Practice) {
  const t = useTranslations('ExamLid')
  const locale = useLocale()
  const items = practice.kind === 'cards' ? practice.cards : practice.questions.map((question) => ({ card: null, question, reps: 0 }))
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<LidAnswer | null>(null)
  const [checked, setChecked] = useState<CheckedQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<null | Problem>(null)
  const [rightCount, setRightCount] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const hasMoved = useRef(false)

  useEffect(() => {
    if (hasMoved.current) heading.current?.focus()
  }, [index])

  const ask = (body: object) =>
    askServer<LidAnswerReply>(`/${locale}${examPath('lid', 'answer')}`, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, method: 'POST' }).catch(
      () => ({ kind: 'failed' }) as const,
    )

  const isDone = index >= items.length
  const item = items[index]

  function next() {
    hasMoved.current = true
    if (checked?.isRight) setRightCount((count) => count + 1)
    setIndex((at) => at + 1)
    setAnswer(null)
    setChecked(null)
    setProblem(null)
  }

  async function check() {
    if (!answer || !item) return
    setBusy(true)
    const reply = await ask(item.card === null ? { given: answer, question: item.question.id } : { card: item.card, given: answer })
    setBusy(false)
    if (reply.kind === 'checked') {
      setChecked(reply.checked)
      setProblem(null)
    } else setProblem(problemOf(reply, 'checkFailed'))
  }

  async function rate(rating: 'again' | 'good' | 'known') {
    if (!item || item.card === null) return next()
    setBusy(true)
    const reply = await ask({ card: item.card, given: answer, rating, reps: item.reps })
    setBusy(false)
    if (reply.kind === 'rated' || reply.kind === 'gone') next()
    else setProblem(problemOf(reply, 'notSaved'))
  }

  if (isDone) return <Finished heading={heading} practice={practice} right={rightCount} total={items.length} />

  const isLast = index === items.length - 1
  return (
    <div className="space-y-4">
      <InBar><PlayerProgress done={index + 1} label={t(practice.kind === 'cards' ? 'cardOf' : 'questionOf', { number: index + 1, total: items.length })} total={items.length} /></InBar>
      <h2 className="font-display text-xl font-semibold text-foreground focus:outline-none" ref={heading} tabIndex={-1}>
        {t(practice.kind === 'cards' ? 'cardOf' : 'questionOf', { number: index + 1, total: items.length })}
      </h2>
      <LidQuestionField answer={answer} checked={checked} disabled={busy || checked !== null} onAnswer={setAnswer} question={item.question} />
      <p className={checked?.isRight === false ? 'font-semibold text-error dark:text-accent-300' : 'font-semibold text-success'} role="status">
        {checked ? t(checked.isRight ? 'right' : 'wrong') : ''}
      </p>
      {checked ? <CheckedAnswer checked={checked} question={item.question} /> : null}
      {problem ? (
        <div className="space-y-2" role="alert">
          <p className="font-semibold text-error dark:text-accent-300">{t(problem)}</p>
          {problem === 'signedOut' ? <SignInInNewTab /> : null}
          {problem === 'duringTest' ? <OriginLink className="font-semibold underline underline-offset-4" href={examPath('lid')}>{t('back')}</OriginLink> : null}
        </div>
      ) : null}
      <InAnswerBar>
      <div className="flex flex-wrap gap-2">
        {problem === 'gone' ? (
          <Button onClick={next} size="lg">{t('next')}</Button>
        ) : checked === null ? (
          <Button disabled={!answer || busy} onClick={check} size="lg">{t(busy ? 'checking' : 'check')}</Button>
        ) : practice.kind === 'quiz' ? (
          <Button onClick={next} size="lg">{t(isLast ? 'seeResult' : 'next')}</Button>
        ) : (
          <>
            <Button disabled={busy} onClick={() => rate(checked.isRight ? 'good' : 'again')} size="lg">{t('next')}</Button>
            {checked.isRight && item.reps === 0 ? (
              <Button disabled={busy} onClick={() => rate('known')} size="lg" variant="secondary">{t('known')}</Button>
            ) : null}
          </>
        )}
      </div>
      </InAnswerBar>
      {checked?.isRight && item.reps === 0 && practice.kind === 'cards' ? <p className="text-sm text-muted">{t('knownHint')}</p> : null}
    </div>
  )
}

function Finished({ heading, practice, right, total }: { heading: React.RefObject<HTMLHeadingElement | null>; practice: Practice; right: number; total: number }) {
  const t = useTranslations('ExamLid')
  const locale = useLocale()
  const inPlayer = useInPlayer()
  const origin = useOrigin()
  useEffect(() => {
    if (total > 0) heading.current?.focus()
  }, [heading, total])

  if (total === 0) return <p className="leading-7 text-muted">{t(practice.kind === 'cards' ? 'noCards' : 'noQuiz')}</p>
  return (
    <div className="space-y-3">
      {inPlayer && practice.kind === 'quiz' ? (
        <ResultHeader headingRef={heading} right={right} title={t('quizResult', { right, total })} total={total} />
      ) : (
        <h2 className="font-display text-2xl font-semibold text-foreground focus:outline-none" ref={heading} tabIndex={-1}>
          {practice.kind === 'cards' ? t('allDone') : t('quizResult', { right, total })}
        </h2>
      )}
      {practice.kind === 'cards' ? <p className="leading-7 text-muted">{t('allDoneHint')}</p> : null}
      <div className="flex flex-wrap gap-2">
        {practice.kind === 'quiz' && practice.topic ? (
          // Loaded anew, for a new round.
          <a className={buttonStyles({ size: 'lg' })} href={`/${locale}${keptFrom(examPath('lid', 'quiz', practice.topic), origin)}`}>{t('again')}</a>
        ) : null}
        <OriginLink className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('lid')}>{t('back')}</OriginLink>
      </div>
    </div>
  )
}
