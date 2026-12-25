'use client'

import { Check, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useId } from 'react'

import { AnswerKeys } from '@/components/player/answer-keys'
import { useInPlayer } from '@/components/player/task-player'
import { lidAnswers, type LidAnswer } from '@/features/exam/lid'
import { cn } from '@/lib/cn'
import type { CheckedQuestion, QuestionView } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * A catalogue question as the test has it (#152): German, with its picture and four options to choose one of. Once it is
 * checked, the right option and a wrong one given are marked, in words too.
 */
export function LidQuestionField({ answer, checked, disabled, number, onAnswer, question }: {
  answer: LidAnswer | null
  checked?: CheckedQuestion | null
  disabled: boolean
  /** Its place in a test, where the questions stand one below the other. */
  number?: number
  onAnswer: (answer: LidAnswer) => void
  question: QuestionView
}) {
  const t = useTranslations('ExamLid')
  const locale = useLocale()
  const name = useId()
  const label = `${name}-question`
  const inPlayer = useInPlayer()

  const picture = question.picture ? (
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private picture from a route of its own, not for the image optimiser */}
          <img alt={question.picture.alt} className="mx-auto max-h-72 w-auto max-w-full rounded-lg bg-white" lang="de" src={`/${locale}${examPath('lid', 'picture', question.id)}`} />
          {question.picture.credit ? <figcaption className="text-center text-xs text-muted">{t('pictureCredit', { credit: question.picture.credit })}</figcaption> : null}
        </figure>
  ) : null

  if (inPlayer) {
    const markOf = (value: LidAnswer) =>
      checked?.right === value ? (checked.given === value ? 'given-correct' : 'correct') : checked && !checked.isRight && checked.given === value ? 'wrong' : undefined
    return (
      <div className="ds-pl-question" lang="de">
        {picture}
        <AnswerKeys
          disabled={disabled}
          lang="de"
          legend={number === undefined ? question.question : `${number}. ${question.question}`}
          onChange={(value) => onAnswer(value as LidAnswer)}
          options={question.options.map((text, index) => ({ keyLabel: lidAnswers[index], state: markOf(lidAnswers[index]), text, value: lidAnswers[index] }))}
          radiogroup
          value={answer}
        >
          <p aria-hidden="true" className="ds-pl-prompt">
            {number === undefined ? null : <span className="ds-pl-number">{number}.</span>}
            <span>{question.question}</span>
          </p>
        </AnswerKeys>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-raised p-3 sm:p-4">
      {picture}
      <div aria-labelledby={label} className="space-y-2" lang="de" role="radiogroup">
        <p className="px-1 font-semibold leading-7 text-foreground" id={label}>
          {number === undefined ? null : <span className="mr-1">{number}.</span>}
          {question.question}
        </p>
        {question.options.map((text, index) => {
          const value = lidAnswers[index]
          const isRight = checked?.right === value
          const isWrong = checked && !checked.isRight && checked.given === value
          return (
            <label
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 has-checked:border-brand-700 has-checked:bg-brand-50 has-focus-visible:ring-2 has-focus-visible:ring-focus has-disabled:cursor-default dark:has-checked:border-brand-300 dark:has-checked:bg-brand-950',
                isRight && 'border-success! bg-success/10!',
                isWrong && 'border-error! bg-error/10!',
              )}
              key={value}
            >
              <input
                checked={answer === value}
                className="size-5 shrink-0 accent-brand-700 dark:accent-brand-300"
                disabled={disabled}
                name={name}
                onChange={() => onAnswer(value)}
                type="radio"
                value={value}
              />
              <span className="min-w-0 grow break-words">
                <span className="mr-1 font-semibold">{value}</span> {text}
              </span>
              {isRight ? <Check aria-hidden="true" className="shrink-0 text-success" size={20} /> : null}
              {isWrong ? <X aria-hidden="true" className="shrink-0 text-error" size={20} /> : null}
            </label>
          )
        })}
      </div>
    </div>
  )
}

/** After a question: whether the answer was right, the right option, and why, where the catalogue says. */
export function CheckedAnswer({ checked, question }: { checked: CheckedQuestion; question: QuestionView }) {
  const t = useTranslations('ExamLid')
  const optionOf = (answer: LidAnswer) => `${answer} ${question.options[lidAnswers.indexOf(answer)]}`
  return (
    <div className="space-y-2 leading-7">
      {checked.isRight ? null : (
        <>
          <p>
            <span className="font-semibold">{t('yourAnswer')}: </span>
            {checked.given ? <span lang="de">{optionOf(checked.given)}</span> : t('noAnswer')}
          </p>
          <p>
            <span className="font-semibold">{t('rightAnswer')}: </span>
            <span lang="de">{optionOf(checked.right)}</span>
          </p>
        </>
      )}
      {checked.explanation ? (
        <div className="rounded-xl bg-surface p-3">
          <p className="font-semibold text-foreground">{t('why')}</p>
          <p lang="de">{checked.explanation.german}</p>
          <p className="text-muted" lang="en">{checked.explanation.english}</p>
        </div>
      ) : null}
    </div>
  )
}
