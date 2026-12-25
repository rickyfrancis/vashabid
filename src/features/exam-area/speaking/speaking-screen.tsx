'use client'

import { ArrowLeftRight, ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useState, type MouseEvent } from 'react'

import { PlayerProgress } from '@/components/player/player-frame'
import { SaveState } from '@/components/player/save-state'
import { InAnswerBar, InBar, useInPlayer, TaskTitle } from '@/components/player/task-player'
import { Button, buttonStyles, Card, Input } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { CreditedImage } from '@/features/memory-hooks/credited-image'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { finishSpeakingTask } from './actions'
import { PossibleAnswers } from './possible-answers'
import { isFinished, stepOf, type Speaker, type SpeakingRun, type SpeakingStep } from './run'
import type { SpeakingTaskView } from './types'
import { useArrival } from './use-arrival'
import { useScreenOn } from './use-screen-on'
import { useSpeakingRun } from './use-speaking-run'
import { examPath } from '@/features/exams/paths'

export type Names = Record<Exclude<Speaker, 'both'>, string>

/** A part of the speaking exam of a mock (#151): no possible answers, nothing kept as practice, and then the next part. */
export interface InMock {
  /** Part 2 of the exam: B's own task, with B's photo. */
  forB?: SpeakingTaskView
  id: number
  names: Names
  onFinished: (names: Names) => void
}
type Kept = 'failed' | 'saved' | 'saving' | 'signed-out'

/** One speaking task for two people at one device (#136). Their names and what they say stay here. */
export function SpeakingScreen({ mock, nextTaskId, task }: { mock?: InMock; nextTaskId: null | number; task: SpeakingTaskView }) {
  const t = useTranslations('ExamSpeaking')
  const alone = useTranslations('ExamSpeakingPractice')
  const locale = useLocale()
  const [names, setNames] = useState<Names>(mock?.names ?? { A: '', B: '' })
  const [kept, setKept] = useState<Kept>('saving')
  const [isAgain, setIsAgain] = useState(false)
  const { back, begin, end, isRunning, left, next, pause, run, start } = useSpeakingRun(task.part)
  const step = run && stepOf(run)
  useScreenOn(step !== null)
  const inPlayer = useInPlayer()

  const nameOf = (person: 'A' | 'B') => names[person].trim() || person
  const swap = () => setNames(({ A, B }) => ({ A: B, B: A }))

  async function keep() {
    setKept('saving')
    try {
      setKept((await finishSpeakingTask(task.id)) ? 'saved' : 'failed')
    } catch (error) {
      setKept(isSessionEnded(error) ? 'signed-out' : 'failed')
    }
  }

  function goOn() {
    const isLast = run && run.index === run.steps.length - 1
    if (isLast && mock) return mock.onFinished(names)
    next()
    if (isLast) void keep()
  }

  return (
    <div className="space-y-5">
      {inPlayer ? null : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-muted" lang="de">{examParts[task.part].label}</p>
          <Link className={buttonStyles({ size: 'sm', variant: 'ghost' })} href={mock ? examPath('dtz-b1', 'mock', mock.id) : examPath('dtz-b1', 'practise')}>
            <X aria-hidden="true" size={16} />
            {t('leave')}
          </Link>
        </div>
      )}
      {run && step ? <InBar><PlayerProgress done={run.index + 1} label={t('step', { number: run.index + 1, total: run.steps.length })} total={run.steps.length} /></InBar> : null}
      {run && isFinished(run) && !mock ? <InBar><SaveState state={kept === 'saving' ? 'saving' : kept === 'saved' ? 'saved' : 'unsent'} /></InBar> : null}

      {!run ? (
        <Setup arrives={isAgain} names={names} onBegin={begin} onNames={setNames} onSwap={swap} together={task.part === 'sprechen-3'} />
      ) : null}

      {/* In a mock exam the way alone is on the mock's own page. */}
      {!run && !mock ? (
        // A plain link: the browser loads that page and with it its leave to use the microphone.
        <a className="block text-center font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200" href={`/${locale}${examPath('dtz-b1', 'practise', 'speaking', task.id, 'record')}`}>
          {task.part === 'sprechen-3' ? alone('withAiPartner') : alone('alone')}
        </a>
      ) : null}

      {run && step ? (
        <>
          <StepView inMock={mock !== undefined} isRunning={isRunning} key={run.index} left={left} nameOf={nameOf} number={run.index + 1} step={step} task={step.speaker === 'B' && mock?.forB ? mock.forB : task} total={run.steps.length} />
          <InAnswerBar>
            <Controls isRunning={isRunning} key={`controls-${run.index}`} left={left} onBack={back} onNext={goOn} onPause={pause} onStart={start} run={run} />
          </InAnswerBar>
        </>
      ) : null}

      {run && isFinished(run) ? (
        <Finished
          kept={kept}
          nextTaskId={nextTaskId}
          onAgain={() => {
            swap()
            setIsAgain(true)
            end()
          }}
          onBack={back}
          onKeep={keep}
        />
      ) : null}
    </div>
  )
}

/** A second tap within this time is the same tap twice, not the wish to go on again. */
const DOUBLE_TAP_MS = 500

/** Whether what has just come onto the page may take a tap yet. */
function useTakesTaps(): boolean {
  const [takesTaps, setTakesTaps] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setTakesTaps(true), DOUBLE_TAP_MS)
    return () => clearTimeout(timer)
  }, [])
  return takesTaps
}

/** The buttons of a step, always in view, and with them that the time is up. Each step has its own. */
function Controls({ isRunning, left, onBack, onNext, onPause, onStart, run }: {
  isRunning: boolean
  left: number
  onBack: () => void
  onNext: () => void
  onPause: () => void
  onStart: () => void
  run: SpeakingRun
}) {
  const t = useTranslations('ExamSpeaking')
  const takesTaps = useTakesTaps()
  const inPlayer = useInPlayer()

  return (
    // In the player the answer bar holds them in view.
    <div className={inPlayer ? undefined : 'sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-border bg-surface p-2 shadow-lg sm:bottom-4'}>
      <p className={left === 0 ? 'px-2 pb-2 font-semibold text-warning dark:text-accent-300' : 'sr-only'} role="status">{left === 0 ? t('timeUp') : ''}</p>
      <div className="grid grid-cols-[auto_1fr_auto] gap-2 whitespace-nowrap">
        <Button aria-label={t('back')} className="px-3!" disabled={run.index === 0} onClick={onBack} size="lg" variant="secondary">
          <ChevronLeft aria-hidden="true" size={20} />
        </Button>
        {isRunning ? (
          <Button className="px-3!" onClick={onPause} size="lg" variant="secondary">
            <Pause aria-hidden="true" size={18} />
            {t('pause')}
          </Button>
        ) : (
          <Button className="px-3!" onClick={onStart} size="lg">
            <Play aria-hidden="true" size={18} />
            {t(run.used > 0 ? 'goOn' : 'start')}
          </Button>
        )}
        <Button aria-disabled={!takesTaps} className="px-3!" onClick={takesTaps ? onNext : undefined} size="lg" variant="secondary">
          {t(run.index === run.steps.length - 1 ? 'finish' : 'next')}
          <ChevronRight aria-hidden="true" size={18} />
        </Button>
      </div>
    </div>
  )
}

function Setup({ arrives, names, onBegin, onNames, onSwap, together }: {
  /** Whether it comes after a run, and not with the page. */
  arrives: boolean
  names: Names
  onBegin: () => void
  onNames: (names: Names) => void
  onSwap: () => void
  together: boolean
}) {
  const t = useTranslations('ExamSpeaking')
  const heading = useArrival<HTMLHeadingElement>(arrives)
  return (
    <Card className="space-y-5 p-5">
      <div className="scroll-mt-4">
        <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('setupTitle')}</TaskTitle>
        <p className="mt-2 text-lg leading-8">{t(together ? 'setupTogether' : 'setupIntro')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(['A', 'B'] as const).map((person) => (
          <label className="block text-sm font-semibold text-foreground" key={person}>
            {t(`name${person}`)}
            <Input autoComplete="off" className="mt-1" maxLength={30} onChange={(event) => onNames({ ...names, [person]: event.target.value })} value={names[person]} />
          </label>
        ))}
      </div>
      <p className="text-sm leading-6 text-muted">
        {t('namesOptional')} {t('notRecorded')}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button onClick={onSwap} size="lg" variant="secondary">
          <ArrowLeftRight aria-hidden="true" size={18} />
          {t('swap')}
        </Button>
        <Button onClick={onBegin} size="lg">{t('begin')}</Button>
      </div>
    </Card>
  )
}

/** `1:05`, the second that has begun counted whole. */
function clockOf(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function StepView({ inMock, isRunning, left, nameOf, number, step, task, total }: {
  inMock: boolean
  isRunning: boolean
  left: number
  nameOf: (person: 'A' | 'B') => string
  number: number
  step: SpeakingStep
  task: SpeakingTaskView
  total: number
}) {
  const t = useTranslations('ExamSpeaking')
  // In the player the bar shows the step: here it is only for a screen reader, with the heading.
  const inPlayer = useInPlayer()
  const { speaker, stage } = step
  const lines = task.examiner[stage] ?? []
  const heading = useArrival<HTMLHeadingElement>()
  const stepId = useId()

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 scroll-mt-4">
          <p className={inPlayer ? 'sr-only' : 'text-sm text-muted'} id={stepId}>{t('step', { number, total })}</p>
          <TaskTitle aria-describedby={stepId} className="break-words font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>
            {speaker === 'both' ? t('bothSpeak', { a: nameOf('A'), b: nameOf('B') }) : t('speaks', { name: nameOf(speaker) })}
          </TaskTitle>
        </div>
        <div
          aria-label={t('timeLeft')}
          className={`shrink-0 rounded-xl border px-3 py-1 text-4xl font-semibold tabular-nums ${isRunning ? 'border-brand-700 text-foreground dark:border-brand-300' : 'border-border text-muted'}`}
          role="timer"
        >
          {clockOf(left)}
        </div>
      </div>

      {lines.length > 0 ? (
        <Card className="p-4">
          <p className="text-sm font-semibold text-muted">{t('readsAloud', { name: nameOf(speaker === 'A' ? 'B' : 'A') })}</p>
          <div className="mt-2 space-y-2 text-xl leading-8 text-foreground" lang="de">
            {lines.map((line, index) => <p key={index}>{line}</p>)}
          </div>
        </Card>
      ) : null}

      <p className="text-lg leading-8">{t(`stages.${stage}`)}</p>
      <TaskSheet task={task} />
      {inMock ? null : <PossibleAnswers stage={stage} task={task.id} />}
    </div>
  )
}

/** What lies on the table in the exam, in German as there. */
function TaskSheet({ task }: { task: SpeakingTaskView }) {
  const t = useTranslations('ExamSpeaking')
  if (!task.photo && !task.situation && task.points.length === 0) return null
  return (
    <section aria-label={t('sheet')} className="rounded-2xl border-2 border-border-strong bg-surface-raised p-4">
      {task.photo ? <CreditedImage altLang="de" image={task.photo} /> : null}
      {task.situation ? <p className="text-lg leading-8" lang="de">{task.situation}</p> : null}
      {task.points.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-6 text-xl leading-8 first:mt-0" lang="de">
          {task.points.map((point) => <li key={point}>{point}</li>)}
        </ul>
      ) : null}
    </section>
  )
}

function Finished({ kept, nextTaskId, onAgain, onBack, onKeep }: {
  kept: Kept
  nextTaskId: null | number
  onAgain: () => void
  onBack: () => void
  onKeep: () => void
}) {
  const heading = useArrival<HTMLHeadingElement>()
  const t = useTranslations('ExamSpeaking')
  const common = useTranslations('Common')
  const inPlayer = useInPlayer()
  const takesTaps = useTakesTaps()
  const waits = takesTaps ? undefined : true
  // Its links too: those would leave the page.
  const swallow = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  const message = { failed: 'saveFailed', saved: 'saved', saving: 'saving', 'signed-out': 'sessionEnded' } as const

  return (
    <Card className="space-y-5 p-5" onClickCapture={takesTaps ? undefined : swallow}>
      <div className="scroll-mt-4">
        <TaskTitle className="font-display text-3xl font-semibold tracking-tight text-foreground outline-none" ref={heading} tabIndex={-1}>{t('doneTitle')}</TaskTitle>
        <p className="mt-2 text-lg leading-8">{t('done')}</p>
        {/* In the player the bar above tells of the save. */}
        <p className="text-muted" role={inPlayer ? undefined : 'status'}>{t(message[kept])}</p>
      </div>
      {kept === 'failed' || kept === 'signed-out' ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button aria-disabled={waits} onClick={onKeep} variant="secondary">{common('retry')}</Button>
          {kept === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
      ) : null}
      <div className="grid gap-2">
        {nextTaskId === null ? null : (
          <Link aria-disabled={waits} className={buttonStyles({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'speaking', nextTaskId)}>{t('nextTask')}</Link>
        )}
        <Button aria-disabled={waits} onClick={onAgain} size="lg" variant="secondary">
          <ArrowLeftRight aria-hidden="true" size={18} />
          {t('again')}
        </Button>
        <Button aria-disabled={waits} onClick={onBack} size="lg" variant="ghost">
          <ChevronLeft aria-hidden="true" size={18} />
          {t('back')}
        </Button>
        <Link aria-disabled={waits} className={buttonStyles({ size: 'lg', variant: 'ghost' })} href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>
      </div>
    </Card>
  )
}
