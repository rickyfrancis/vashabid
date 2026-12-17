'use client'

import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useId, useState } from 'react'

import { Button, buttonStyles, Card } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { beginSecondVersion, beginWriting, readWriting } from './actions'
import { EXAM_MINUTES } from './letter'
import { LetterEditor } from './letter-editor'
import { Corrections, LetterGrade } from './letter-grade'
import { LetterWithoutGrade } from './letter-without-grade'
import type { GradeComparison } from './grade'
import type { SubmissionMode } from './states'
import { TaskSheet } from './task-sheet'
import type { GradingOffer, LetterView, WritingView } from './types'

/** How often the page asks for a grade that is on its way. */
const ASK_EVERY = 4_000

/** A letter task from the plan to the second version (#140). The server has the state; this page shows it. */
export function WritingScreen({ offer: firstOffer, view: firstView }: { offer: GradingOffer; view: WritingView }) {
  const t = useTranslations('ExamWriting')
  const [view, setView] = useState(firstView)
  const [offer, setOffer] = useState(firstOffer)
  const { comparison, first, model, second, secondsLeft, task } = view
  const latest = second ?? first
  const isWaiting = latest?.state === 'waiting' || latest?.state === 'running'

  const onView = useCallback((next: null | WritingView) => next && setView(next), [])
  const onAgreed = () => setOffer((current) => (current.kind === 'ask' ? { ...current, kind: 'agreed' } : current))
  const own = { offer, onAgreed, onView }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted" lang="de">{examParts.schreiben.label}</p>
        <Link className={buttonStyles({ size: 'sm', variant: 'ghost' })} href="/exam/practise">
          <X aria-hidden="true" size={16} />
          {t('toPractise')}
        </Link>
      </div>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('chooseTitle')}</h1>
      <TaskSheet task={task} />

      {!latest ? <Beginning onView={onView} task={task.id} /> : null}

      {latest?.state === 'draft' ? (
        <LetterEditor {...own} draft={latest} key={latest.id} secondsLeft={second ? null : secondsLeft} task={task}>
          {second && first ? (
            <>
              <p className="leading-7 text-muted">{t('write.introSecond')}</p>
              {first.grade && first.grade.corrections.length > 0 ? <Corrections corrections={first.grade.corrections} /> : null}
            </>
          ) : null}
        </LetterEditor>
      ) : null}

      {isWaiting ? <Waiting onView={onView} task={task.id} /> : null}

      {comparison ? <Comparison comparison={comparison} /> : null}
      {latest?.state === 'done' && latest.grade ? (
        <>
          <LetterGrade grade={latest.grade} />
          {latest.grade.zero === 'too-short' ? null : <Corrections corrections={latest.grade.corrections} />}
        </>
      ) : null}
      {latest?.state === 'failed' ? (
        <LetterWithoutGrade {...own} failure={latest.failure ?? 'failed'} key={`${latest.id} ${latest.failure}`} letter={latest.id} task={task.id} />
      ) : null}

      {latest && latest.state !== 'draft' ? [second, first].map((letter) => letter && <WrittenText key={letter.id} letter={letter} version={letter === second ? 2 : 1} />) : null}

      {first && !second && (first.state === 'done' || first.state === 'failed') ? (
        <div className="space-y-2">
          <ActionButton onAct={() => beginSecondVersion(task.id)} onView={onView}>{t('second.start')}</ActionButton>
          {model ? null : <p className="text-center text-sm text-muted">{t('second.hint')}</p>}
        </div>
      ) : null}

      {model ? (
        <details className="rounded-2xl border border-border bg-surface px-5" key={latest?.id}>
          <summary className="cursor-pointer py-4 text-lg font-semibold text-brand-700 dark:text-brand-300">{t('model.show')}</summary>
          <div className="space-y-4 pb-5">
            <p className="whitespace-pre-line text-lg leading-8 text-foreground" lang="de">{model.text}</p>
            {model.explanation ? (
              <div>
                <h3 className="font-semibold text-foreground">{t('model.why')}</h3>
                <p className="leading-7" lang="en">{model.explanation.english}</p>
                <p className="leading-7 text-muted" lang="de">{model.explanation.german}</p>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      {second && (second.state === 'done' || second.state === 'failed') ? (
        <ActionButton onAct={() => beginWriting(task.id, 'practice')} onView={onView} variant="secondary">{t('anew')}</ActionButton>
      ) : null}
    </div>
  )
}

/** A button that changes what is on the server and shows what it is like then. */
function ActionButton({ children, onAct, onView, variant }: {
  children: string
  onAct: () => Promise<null | WritingView>
  onView: (view: null | WritingView) => void
  variant?: 'secondary'
}) {
  const t = useTranslations('ExamWriting')
  const [state, setState] = useState<'busy' | 'failed' | 'idle'>('idle')
  async function act() {
    setState('busy')
    try {
      onView(await onAct())
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <Button className="w-full" disabled={state === 'busy'} onClick={act} size="lg" variant={variant}>{children}</Button>
      {state === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('failure.actionFailed')}</p> : null}
    </>
  )
}

function Beginning({ onView, task }: { onView: (view: null | WritingView) => void; task: number }) {
  const t = useTranslations('ExamWriting.start')
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(['practice', 'exam'] as const satisfies readonly SubmissionMode[]).map((mode) => (
        <Card className="flex flex-col justify-between gap-3 p-4" key={mode}>
          <p className="leading-7 text-muted">{t(`${mode}Hint`, { minutes: EXAM_MINUTES })}</p>
          <ActionButton onAct={() => beginWriting(task, mode)} onView={onView} variant={mode === 'exam' ? 'secondary' : undefined}>{t(mode)}</ActionButton>
        </Card>
      ))}
    </div>
  )
}

function Waiting({ onView, task }: { onView: (view: null | WritingView) => void; task: number }) {
  const t = useTranslations('ExamWriting.waiting')
  const [problem, setProblem] = useState<'lost' | 'signed-out' | null>(null)

  useEffect(() => {
    let isHere = true
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      try {
        // A page nobody looks at asks when somebody does again.
        if (document.visibilityState === 'visible') {
          const view = await readWriting(task)
          if (!isHere) return
          setProblem(null)
          onView(view)
        }
      } catch (error) {
        if (isHere) setProblem(isSessionEnded(error) ? 'signed-out' : 'lost')
      }
      if (isHere) timer = setTimeout(ask, ASK_EVERY)
    }
    timer = setTimeout(ask, ASK_EVERY)
    return () => {
      isHere = false
      clearTimeout(timer)
    }
  }, [onView, task])

  return (
    <Card className="p-5">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('title')}</h2>
      <p className="mt-2 text-lg leading-8">{t('text')}</p>
      <div className="mt-2 text-muted" role="status">
        {problem ? t(problem) : null}
      </div>
      {problem === 'signed-out' ? <SignInInNewTab /> : null}
    </Card>
  )
}

function Comparison({ comparison }: { comparison: GradeComparison }) {
  const t = useTranslations('ExamWriting')
  const titleId = useId()
  const { change, criteria } = comparison
  return (
    <Card aria-labelledby={titleId} className="p-5" role="region">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('second.compareTitle')}</h2>
      <p className="mt-1 text-lg font-semibold">{t(change > 0 ? 'second.better' : change < 0 ? 'second.worse' : 'second.same', { points: Math.abs(change) })}</p>
      <dl className="mt-3 divide-y divide-border">
        {criteria.map(({ criterion, first, second }) => (
          <div className="flex flex-wrap justify-between gap-x-4 py-2" key={criterion}>
            <dt>{t(`grade.criteria.${criterion}`)}</dt>
            <dd className={first === second ? 'text-muted' : 'font-semibold text-foreground'}>{t('second.change', { first, second })}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function WrittenText({ letter, version }: { letter: LetterView; version: 1 | 2 }) {
  const t = useTranslations('ExamWriting')
  return (
    <details className="rounded-2xl border border-border bg-surface px-5">
      <summary className="cursor-pointer py-4 font-semibold text-foreground">{t('yourText')}: {t(`version.${version}`)}</summary>
      <p className="whitespace-pre-line break-words pb-5 text-lg leading-8" lang="de">{letter.text}</p>
    </details>
  )
}
