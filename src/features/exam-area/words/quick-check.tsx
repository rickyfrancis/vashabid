'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { PlayerProgress } from '@/components/player/player-frame'
import { InAnswerBar, InBar, useInPlayer } from '@/components/player/task-player'
import { Button, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { useArrival } from '../speaking/use-arrival'
import { finishQuickCheck, nextQuickCheckGroup, quickCheckQuestions } from './actions'
import type { GroupSource } from './service'
import type { PathPlace, QuickCheckGroup, QuickCheckOutcome, QuickCheckQuestion } from './types'
import { examPath } from '@/features/exams/paths'

interface Answer {
  choice: null | string
  wordId: number
}

/** Where a group stands: ticking, answering its questions, done, or no longer to be checked by the server. */
type Step =
  | { kind: 'asking'; answers: Answer[]; questions: QuickCheckQuestion[]; token: string }
  | { kind: 'done'; outcome: QuickCheckOutcome }
  | { kind: 'invalid' }
  | { kind: 'ticking' }

const headingStyle = 'font-display text-2xl font-semibold tracking-tight text-foreground outline-none'

/**
 * The quick check (#145): a group of list words to tick, then two of the ticked ones asked by meaning, then what became
 * known words. The ticks live here until the group ends, so a failed request loses none of them and can be sent again.
 * The server signs what it asked: a group it can no longer check (an old page, another tab) is started again.
 */
export function QuickCheck({ from, group: first }: { from: GroupSource; group: QuickCheckGroup }) {
  const t = useTranslations('ExamArea.words')
  const language = useLocale() === 'bn' ? 'bn' : 'en'
  const [group, setGroup] = useState(first)
  const [number, setNumber] = useState(1)
  const [round, setRound] = useState(0)
  const [ticked, setTicked] = useState<number[]>([])
  const [step, setStep] = useState<Step>({ kind: 'ticking' })
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  // Set at once, not at the next render: a second tap before it sends nothing twice.
  const busy = useRef(false)

  /** Runs one request at a time; a failure leaves everything as it was, a refusal offers to start again. */
  async function request<Result extends { kind: string }>(send: () => Promise<Result>, apply: (result: Result) => Promise<void> | void) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setFailed(false)
    try {
      const result = await send()
      if (result.kind === 'error') setFailed(true)
      else if (result.kind === 'invalid') setStep({ kind: 'invalid' })
      else {
        // What it does next may be a request of its own (a group with nothing to ask ends at once).
        busy.current = false
        await apply(result)
      }
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  const finish = (token: string, answers: Answer[]) =>
    request(
      () => finishQuickCheck({ answers, ticked, token }),
      (result) => {
        if (result.kind === 'done') setStep({ kind: 'done', outcome: result.outcome })
      },
    )

  function goOn() {
    void request(
      () => quickCheckQuestions(ticked, language),
      async (result) => {
        if (result.kind !== 'questions') return
        if (result.questions.length === 0) return finish(result.token, [])
        setStep({ answers: [], kind: 'asking', questions: result.questions, token: result.token })
      },
    )
  }

  function answer(choice: null | string) {
    if (step.kind !== 'asking' || busy.current) return
    const answers = [...step.answers, { choice, wordId: step.questions[step.answers.length].wordId }]
    if (answers.length < step.questions.length) setStep({ ...step, answers })
    else void finish(step.token, answers)
  }

  /** The group after this place, or with none the first group again. */
  function showGroup(after: null | PathPlace) {
    void request(
      () => nextQuickCheckGroup(from, after),
      (result) => {
        if (result.kind !== 'group') return
        setGroup(result.group)
        setNumber((current) => (after === null ? 1 : current + 1))
        if (after === null) setRound((current) => current + 1)
        setTicked([])
        setStep({ kind: 'ticking' })
      },
    )
  }

  const toggle = (id: number) => setTicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]))

  return (
    <div aria-busy={pending} className="space-y-5">
      {step.kind === 'ticking' ? (
        <Ticking
          arrived={number > 1 || round > 0}
          group={group}
          key={`${round}-${number}`}
          number={number}
          onGoOn={goOn}
          onToggle={toggle}
          pending={pending}
          ticked={ticked}
        />
      ) : null}
      {step.kind === 'asking' ? (
        <InBar>
          <PlayerProgress done={step.answers.length + 1} label={t('question', { count: step.questions.length, number: step.answers.length + 1 })} total={step.questions.length} />
        </InBar>
      ) : null}
      {step.kind === 'asking' ? (
        <Question
          count={step.questions.length}
          key={`${round}-${number}-${step.answers.length}`}
          number={step.answers.length + 1}
          onAnswer={answer}
          pending={pending}
          question={step.questions[step.answers.length]}
        />
      ) : null}
      {step.kind === 'done' ? (
        <Done key={`${round}-${number}-done`} known={step.outcome.known} next={group.next} onNext={showGroup} pending={pending} />
      ) : null}
      {step.kind === 'invalid' ? <StartAgain key={`${round}-${number}-invalid`} onStart={() => showGroup(null)} pending={pending} /> : null}
      {/* There from the start, so that a screen reader reads what it says when a group ends. */}
      <div role="status">
        {step.kind === 'done'
          ? step.outcome.takenBack.map(({ headword, id }) => (
              <p className="leading-7 text-foreground" key={id}>
                {t.rich('takenBack', { de: (chunks) => <span lang="de">{chunks}</span>, word: headword })}
              </p>
            ))
          : null}
      </div>
      {failed ? (
        <p className="rounded-xl border border-border bg-surface-raised p-4 text-sm leading-6 text-foreground" role="alert">
          {t('error')}
        </p>
      ) : null}
    </div>
  )
}

function Ticking({
  arrived,
  group,
  number,
  onGoOn,
  onToggle,
  pending,
  ticked,
}: {
  arrived: boolean
  group: QuickCheckGroup
  number: number
  onGoOn: () => void
  onToggle: (id: number) => void
  pending: boolean
  ticked: number[]
}) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>(arrived)
  const inPlayer = useInPlayer()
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
      <InAnswerBar>
        {/* Above the bottom tabs on a phone; the player's answer bar holds itself in view. */}
        <div className={inPlayer ? 'flex items-center justify-between gap-3' : 'sticky bottom-16 flex items-center justify-between gap-3 rounded-xl bg-surface/95 py-2 sm:static'}>
          <p className="text-sm text-muted">{t('ticked', { count: ticked.length })}</p>
          <Button aria-disabled={pending} onClick={onGoOn} size="lg">
            {t('goOn')}
          </Button>
        </div>
      </InAnswerBar>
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
  question: QuickCheckQuestion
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
            <Button
              aria-disabled={pending}
              className="w-full justify-start py-2 text-start"
              lang={question.language}
              onClick={() => onAnswer(option)}
              size="lg"
              variant="secondary"
            >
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
  known,
  next,
  onNext,
  pending,
}: {
  known: number
  next: null | PathPlace
  onNext: (after: PathPlace) => void
  pending: boolean
}) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <section aria-labelledby="quick-check-done" className="space-y-4">
      <h2 className={headingStyle} id="quick-check-done" ref={heading} tabIndex={-1}>
        {t('doneKnown', { count: known })}
      </h2>
      <div className="flex flex-wrap gap-3">
        {next !== null ? (
          <Button aria-disabled={pending} onClick={() => onNext(next)} size="lg">
            {t('next')}
          </Button>
        ) : (
          <p className="w-full leading-7 text-muted">{t('last')}</p>
        )}
        <Link className={buttonStyles({ size: 'lg', variant: next === null ? 'primary' : 'secondary' })} href={examPath('dtz-b1', 'words')}>
          {t('backToWords')}
        </Link>
      </div>
    </section>
  )
}

/** The server could not check this group any more: nothing was stored, and the quick check starts again. */
function StartAgain({ onStart, pending }: { onStart: () => void; pending: boolean }) {
  const t = useTranslations('ExamArea.words')
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <section aria-labelledby="quick-check-invalid" className="space-y-4">
      <h2 className={headingStyle} id="quick-check-invalid" ref={heading} tabIndex={-1}>
        {t('invalid')}
      </h2>
      <Button aria-disabled={pending} onClick={onStart} size="lg">
        {t('startAgain')}
      </Button>
    </section>
  )
}
