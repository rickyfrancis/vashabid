'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { PlacementQuestion } from '@/features/placement-test/placement-question'
import { useArrival } from '../speaking/use-arrival'
import { finishQuickCheck, nextQuickCheckGroup, quickCheckQuestions } from './actions'
import type { GroupSource } from './service'
import type { QuickCheckGroup, QuickCheckOutcome } from './types'

interface Answer {
  choice: null | string
  wordId: number
}

/** Where a group stands: ticking, answering its questions, or done. */
type Step =
  | { kind: 'asking'; answers: Answer[]; questions: PlacementQuestion[] }
  | { kind: 'done'; outcome: QuickCheckOutcome }
  | { kind: 'ticking' }

const headingStyle = 'font-display text-2xl font-semibold tracking-tight text-foreground outline-none'

/**
 * The quick check (#145): a group of list words to tick, then two of the ticked ones asked by meaning, then what became
 * known words. The ticks live here until the group ends, so a failed request loses none of them and can be sent again.
 */
export function QuickCheck({ from, group: first }: { from: GroupSource; group: QuickCheckGroup }) {
  const t = useTranslations('ExamArea.words')
  const [group, setGroup] = useState(first)
  const [number, setNumber] = useState(1)
  const [ticked, setTicked] = useState<number[]>([])
  const [step, setStep] = useState<Step>({ kind: 'ticking' })
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<'error' | 'invalid' | null>(null)

  /** Runs a request once at a time; a failure leaves everything as it was. */
  async function request<Result extends { kind: string }>(send: () => Promise<Result>, apply: (result: Result) => void) {
    if (pending) return
    setPending(true)
    setFailed(null)
    try {
      const result = await send()
      if (result.kind === 'error' || result.kind === 'invalid') setFailed(result.kind)
      else apply(result)
    } catch {
      setFailed('error')
    } finally {
      setPending(false)
    }
  }

  const finish = (answers: Answer[]) =>
    request(
      () => finishQuickCheck({ answers, ticked }),
      (result) => {
        if (result.kind === 'done') setStep({ kind: 'done', outcome: result.outcome })
      },
    )

  function goOn() {
    if (ticked.length === 0) return void finish([])
    void request(
      () => quickCheckQuestions(ticked),
      (result) => {
        if (result.kind !== 'questions') return
        if (result.questions.length === 0) return void finish([])
        setStep({ answers: [], kind: 'asking', questions: result.questions })
      },
    )
  }

  function answer(choice: null | string) {
    if (step.kind !== 'asking' || pending) return
    const answers = [...step.answers, { choice, wordId: step.questions[step.answers.length].wordId }]
    if (answers.length < step.questions.length) setStep({ ...step, answers })
    else void finish(answers)
  }

  function nextGroup(after: number) {
    void request(
      () => nextQuickCheckGroup(from, after),
      (result) => {
        if (result.kind !== 'group') return
        setGroup(result.group)
        setNumber((current) => current + 1)
        setTicked([])
        setStep({ kind: 'ticking' })
      },
    )
  }

  const toggle = (id: number) => setTicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]))

  return (
    <div aria-busy={pending} className="space-y-5">
      {step.kind === 'ticking' ? (
        <Ticking group={group} key={`${number}`} number={number} onGoOn={goOn} onToggle={toggle} pending={pending} ticked={ticked} />
      ) : null}
      {step.kind === 'asking' ? (
        <Question
          count={step.questions.length}
          key={`${number}-${step.answers.length}`}
          number={step.answers.length + 1}
          onAnswer={answer}
          pending={pending}
          question={step.questions[step.answers.length]}
        />
      ) : null}
      {step.kind === 'done' ? (
        <Done key={`${number}-done`} next={group.next} onNext={nextGroup} outcome={step.outcome} pending={pending} />
      ) : null}
      {failed ? (
        <p className="rounded-xl border border-border bg-surface-raised p-4 text-sm leading-6 text-foreground" role="alert">
          {t(failed)}
        </p>
      ) : null}
    </div>
  )
}

function Ticking({
  group,
  number,
  onGoOn,
  onToggle,
  pending,
  ticked,
}: {
  group: QuickCheckGroup
  number: number
  onGoOn: () => void
  onToggle: (id: number) => void
  pending: boolean
  ticked: number[]
}) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>(number > 1)
  if (group.words.length === 0) return <p className="leading-7 text-muted">{t('noneLeft')}</p>

  return (
    <section aria-labelledby="quick-check-group" className="space-y-4">
      <h2 className={headingStyle} id="quick-check-group" ref={heading} tabIndex={-1}>
        {t('group', { number })}
      </h2>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold text-foreground">{t('legend')}</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {group.words.map(({ headword, id }) => (
            <li key={id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 dark:has-[:checked]:bg-brand-950">
                <input
                  checked={ticked.includes(id)}
                  className="size-6 shrink-0 accent-brand-700 dark:accent-brand-300"
                  onChange={() => onToggle(id)}
                  type="checkbox"
                />
                <span className="text-lg font-semibold break-words text-foreground" lang="de">
                  {headword}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="sticky bottom-16 flex items-center justify-between gap-3 rounded-xl bg-surface/95 py-2 sm:static">
        <p className="text-sm text-muted">{t('ticked', { count: ticked.length })}</p>
        <Button aria-disabled={pending} onClick={onGoOn} size="lg">
          {t('goOn')}
        </Button>
      </div>
    </section>
  )
}

function Question({
  count,
  number,
  onAnswer,
  pending,
  question,
}: {
  count: number
  number: number
  onAnswer: (choice: null | string) => void
  pending: boolean
  question: PlacementQuestion
}) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <section aria-labelledby="quick-check-question" className="space-y-4">
      <h2 className="outline-none" id="quick-check-question" ref={heading} tabIndex={-1}>
        <span className="block text-sm font-semibold text-muted">{t('question', { count, number })}</span>{' '}
        <span className="block text-sm font-semibold text-foreground">{t('ask')}</span>{' '}
        <span className="mt-2 block font-display text-3xl font-semibold tracking-tight break-words text-foreground" lang="de">
          {question.headword}
        </span>
      </h2>
      <ul className="grid gap-2">
        {question.options.map((option) => (
          <li key={option}>
            <Button aria-disabled={pending} className="w-full justify-start py-2 text-start" lang="en" onClick={() => onAnswer(option)} size="lg" variant="secondary">
              {option}
            </Button>
          </li>
        ))}
      </ul>
      <Button aria-disabled={pending} onClick={() => onAnswer(null)} variant="ghost">
        {t('dontKnow')}
      </Button>
    </section>
  )
}

function Done({
  next,
  onNext,
  outcome,
  pending,
}: {
  next: null | number
  onNext: (after: number) => void
  outcome: QuickCheckOutcome
  pending: boolean
}) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <section aria-labelledby="quick-check-done" className="space-y-4">
      <div role="status">
        <h2 className={headingStyle} id="quick-check-done" ref={heading} tabIndex={-1}>
          {t('doneKnown', { count: outcome.known })}
        </h2>
        {outcome.takenBack.map(({ headword, id }) => (
          <p className="mt-2 leading-7 text-foreground" key={id}>
            {t.rich('takenBack', { de: (chunks) => <span lang="de">{chunks}</span>, word: headword })}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {next !== null ? (
          <Button aria-disabled={pending} onClick={() => onNext(next)} size="lg">
            {t('next')}
          </Button>
        ) : (
          <p className="w-full leading-7 text-muted">{t('last')}</p>
        )}
        <Link className={buttonStyles({ size: 'lg', variant: next === null ? 'primary' : 'secondary' })} href="/exam/words">
          {t('backToWords')}
        </Link>
      </div>
    </section>
  )
}
