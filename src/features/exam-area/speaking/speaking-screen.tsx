'use client'

import { ArrowLeftRight, ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button, buttonStyles, Card, Input } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { examParts } from '@/features/exam/parts'
import { Link } from '@/features/i18n/navigation'
import { CreditedImage } from '@/features/memory-hooks/credited-image'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { finishSpeakingTask } from './actions'
import { PossibleAnswers } from './possible-answers'
import { isFinished, stepOf, type Speaker, type SpeakingStep } from './run'
import type { SpeakingTaskView } from './types'
import { useScreenOn } from './use-screen-on'
import { useSpeakingRun } from './use-speaking-run'

type Names = Record<Exclude<Speaker, 'both'>, string>
type Kept = 'failed' | 'saved' | 'saving' | 'signed-out'

/** One speaking task for two people at one device (#136). Their names and what they say stay here. */
export function SpeakingScreen({ nextTaskId, task }: { nextTaskId: null | number; task: SpeakingTaskView }) {
  const t = useTranslations('ExamSpeaking')
  const [names, setNames] = useState<Names>({ A: '', B: '' })
  const [kept, setKept] = useState<Kept>('saving')
  const { back, begin, end, isRunning, left, next, pause, run, start } = useSpeakingRun(task.part)
  const step = run && stepOf(run)
  useScreenOn(step !== null)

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
    next()
    if (run && run.index === run.steps.length - 1) void keep()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted" lang="de">{examParts[task.part].label}</p>
        <Link className={buttonStyles({ size: 'sm', variant: 'ghost' })} href="/exam/practise">
          <X aria-hidden="true" size={16} />
          {t('leave')}
        </Link>
      </div>

      {!run ? (
        <Setup names={names} onBegin={begin} onNames={setNames} onSwap={swap} together={task.part === 'sprechen-3'} />
      ) : null}

      {run && step ? (
        <>
          <StepView isRunning={isRunning} key={run.index} left={left} nameOf={nameOf} number={run.index + 1} step={step} task={task} total={run.steps.length} />
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-[auto_1fr_auto] gap-2 whitespace-nowrap rounded-2xl border border-border bg-surface p-2 shadow-lg sm:bottom-4">
            <Button aria-label={t('back')} className="px-3!" disabled={run.index === 0} onClick={back} size="lg" variant="secondary">
              <ChevronLeft aria-hidden="true" size={20} />
            </Button>
            {isRunning ? (
              <Button className="px-3!" onClick={pause} size="lg" variant="secondary">
                <Pause aria-hidden="true" size={18} />
                {t('pause')}
              </Button>
            ) : (
              <Button className="px-3!" onClick={start} size="lg">
                <Play aria-hidden="true" size={18} />
                {t(run.used > 0 ? 'goOn' : 'start')}
              </Button>
            )}
            <Button className="px-3!" onClick={goOn} size="lg" variant="secondary">
              {t(run.index === run.steps.length - 1 ? 'finish' : 'next')}
              <ChevronRight aria-hidden="true" size={18} />
            </Button>
          </div>
        </>
      ) : null}

      {run && isFinished(run) ? (
        <Finished
          kept={kept}
          nextTaskId={nextTaskId}
          onAgain={() => {
            swap()
            end()
          }}
          onKeep={keep}
        />
      ) : null}
    </div>
  )
}

function Setup({ names, onBegin, onNames, onSwap, together }: {
  names: Names
  onBegin: () => void
  onNames: (names: Names) => void
  onSwap: () => void
  together: boolean
}) {
  const t = useTranslations('ExamSpeaking')
  return (
    <Card className="space-y-5 p-5">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('setupTitle')}</h1>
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

function StepView({ isRunning, left, nameOf, number, step, task, total }: {
  isRunning: boolean
  left: number
  nameOf: (person: 'A' | 'B') => string
  number: number
  step: SpeakingStep
  task: SpeakingTaskView
  total: number
}) {
  const t = useTranslations('ExamSpeaking')
  const { speaker, stage } = step
  const lines = task.examiner[stage] ?? []

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted">{t('step', { number, total })}</p>
          <h1 aria-live="polite" className="break-words font-display text-3xl font-semibold tracking-tight text-foreground">
            {speaker === 'both' ? t('bothSpeak', { a: nameOf('A'), b: nameOf('B') }) : t('speaks', { name: nameOf(speaker) })}
          </h1>
        </div>
        <div
          aria-label={t('timeLeft')}
          className={`shrink-0 rounded-xl border px-3 py-1 text-4xl font-semibold tabular-nums ${isRunning ? 'border-brand-700 text-foreground dark:border-brand-300' : 'border-border text-muted'}`}
          role="timer"
        >
          {clockOf(left)}
        </div>
      </div>
      <p className="min-h-6 font-semibold text-warning dark:text-accent-300" role="status">{left === 0 ? t('timeUp') : ''}</p>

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
      <PossibleAnswers stage={stage} task={task.id} />
    </div>
  )
}

/** What lies on the table in the exam, in German as there. */
function TaskSheet({ task }: { task: SpeakingTaskView }) {
  const t = useTranslations('ExamSpeaking')
  if (!task.photo && !task.situation && task.points.length === 0) return null
  return (
    <section aria-label={t('sheet')} className="rounded-2xl border-2 border-border-strong bg-surface-raised p-4" lang="de">
      {task.photo ? <CreditedImage image={task.photo} /> : null}
      {task.situation ? <p className="text-lg leading-8">{task.situation}</p> : null}
      {task.points.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-6 text-xl leading-8 first:mt-0">
          {task.points.map((point) => <li key={point}>{point}</li>)}
        </ul>
      ) : null}
    </section>
  )
}

function Finished({ kept, nextTaskId, onAgain, onKeep }: { kept: Kept; nextTaskId: null | number; onAgain: () => void; onKeep: () => void }) {
  const t = useTranslations('ExamSpeaking')
  const common = useTranslations('Common')
  const message = { failed: 'saveFailed', saved: 'saved', saving: 'saving', 'signed-out': 'sessionEnded' } as const

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">{t('doneTitle')}</h1>
        <p className="mt-2 text-lg leading-8">{t('done')}</p>
        <p className="text-muted" role="status">{t(message[kept])}</p>
      </div>
      {kept === 'failed' || kept === 'signed-out' ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onKeep} variant="secondary">{common('retry')}</Button>
          {kept === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
      ) : null}
      <div className="grid gap-2">
        {nextTaskId === null ? null : (
          <Link className={buttonStyles({ size: 'lg' })} href={`/exam/practise/speaking/${nextTaskId}`}>{t('nextTask')}</Link>
        )}
        <Button onClick={onAgain} size="lg" variant="secondary">
          <ArrowLeftRight aria-hidden="true" size={18} />
          {t('again')}
        </Button>
        <Link className={buttonStyles({ size: 'lg', variant: 'ghost' })} href="/exam/practise">{t('toPractise')}</Link>
      </div>
    </Card>
  )
}
