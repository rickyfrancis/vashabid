'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { Button, Card } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { MAX_SAMPLE_SECONDS } from '@/features/voice-samples/steps'
import { useRecording, type MicrophoneFailure } from '@/features/voice-samples/use-recording'
import { useClockTime } from '@/features/voice-samples/voice-samples'
import { finishSpeakingTask } from '../actions'
import { UnsavedGuard } from '../../player/unsaved-guard'
import { PartHeading } from '../../writing/part-heading'
import type { PracticeView } from './types'
import { examPath } from '@/features/exams/paths'

type TaskSteps = PracticeView['task']['steps']

/** What one could answer, to compare with what was said. */
export function ModelAnswer({ lines }: { lines: string[] }) {
  const t = useTranslations('ExamSpeakingPractice.local')
  if (lines.length === 0) return null
  return (
    <div className="space-y-1 rounded-lg border border-border bg-surface-muted p-3">
      <p className="text-sm font-semibold text-foreground">{t('model')}</p>
      <p className="text-sm text-muted">{t('compare')}</p>
      <ul className="list-disc space-y-1 pl-5">
        {lines.map((line) => <li key={line} lang="de">{line}</li>)}
      </ul>
    </div>
  )
}

/**
 * Keeps that the learner practised the task today, without a transcript (#170): what they said is not kept; only the
 * server's note of the day, as for a task for two. With `auto`, when there is a recording of this visit, it is kept
 * without a tap; else, and after a failure, the button does it.
 */
export function Practised({ auto, task }: { auto: boolean; task: number }) {
  const t = useTranslations('ExamSpeakingPractice.local')
  const [state, setState] = useState<'busy' | 'failed' | 'idle' | 'kept'>('idle')
  const asked = useRef(false)
  const keep = async () => {
    asked.current = true
    setState('busy')
    try {
      setState((await finishSpeakingTask(task)) ? 'kept' : 'failed')
    } catch {
      setState('failed')
    }
  }
  const keepByItself = useEffectEvent(() => {
    if (!asked.current) void keep()
  })
  useEffect(() => {
    if (auto) keepByItself()
  }, [auto])

  if (state === 'kept') return <p className="font-semibold text-success" role="status">{t('kept')}</p>
  if (auto && state !== 'failed') return null
  return (
    <div className="space-y-2">
      <Button disabled={state === 'busy'} onClick={() => void keep()} size="lg" variant="secondary">{t('practised')}</Button>
      {state === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('keepFailed')}</p> : null}
    </div>
  )
}

/**
 * Where no speech service writes down what is said (#170): record, listen back and compare with the model answer, all on
 * this device. No recording is sent; the task counts as practised as soon as there is one.
 */
export function LocalPractice({ createRecorder, steps, task }: { createRecorder: () => AttemptRecorder; steps: TaskSteps; task: number }) {
  const t = useTranslations('ExamSpeakingPractice.local')
  const [practised, setPractised] = useState(false)
  return (
    <div className="space-y-5">
      <Card className="p-5"><p className="leading-7">{t('intro')}</p></Card>
      <ol className="space-y-5">
        {steps.map((step, index) => (
          <li key={step.question}>
            <LocalStep createRecorder={createRecorder} index={index} onRecorded={() => setPractised(true)} step={step} total={steps.length} />
          </li>
        ))}
      </ol>
      {practised ? <Practised auto task={task} /> : null}
    </div>
  )
}

function LocalStep({ createRecorder, index, onRecorded, step, total }: { createRecorder: () => AttemptRecorder; index: number; onRecorded: () => void; step: TaskSteps[number]; total: number }) {
  const t = useTranslations('ExamSpeakingPractice')
  const local = useTranslations('ExamSpeakingPractice.local')
  const microphone = useTranslations('VoiceSamples.notices')
  const stages = useTranslations('ExamSpeaking.stages')
  const clockTime = useClockTime()
  const [problem, setProblem] = useState<MicrophoneFailure | null>(null)
  const { elapsed, phase, recording, start, stop } = useRecording(createRecorder, setProblem, onRecorded)
  const status = phase === 'asking' ? t('record.asking') : phase === 'recording' ? t('record.recording') : ''
  return (
    <Card className="space-y-3 p-5">
      <UnsavedGuard active={phase === 'recording'} what="recording" />
      <p className="text-sm font-semibold text-muted">{t('step', { number: index + 1, total })}</p>
      <p className="text-sm leading-6 text-muted">{stages(step.stage)}</p>
      <PartHeading arrives={false} lang="de">{step.question}</PartHeading>
      <p className="font-semibold text-foreground" role="status">{status}</p>
      {phase === 'recording' ? (
        <>
          <p aria-hidden="true" className="text-3xl font-semibold tabular-nums text-foreground">{t('record.time', { limit: clockTime(MAX_SAMPLE_SECONDS), time: clockTime(elapsed) })}</p>
          <Button onClick={stop} size="lg">{t('record.stop')}</Button>
        </>
      ) : (
        <Button disabled={phase === 'asking'} onClick={() => { setProblem(null); start() }} size="lg" variant={recording ? 'secondary' : undefined}>
          {recording ? t('record.again') : t('record.start')}
        </Button>
      )}
      {problem ? <p className="font-semibold leading-7 text-error dark:text-accent-300" role="alert">{microphone(problem)}</p> : null}
      {recording ? (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-foreground">{local('yourRecording')}</p>
          <audio aria-label={local('yourRecording')} controls src={recording.url} />
          <ModelAnswer lines={step.model} />
        </div>
      ) : null}
    </Card>
  )
}

/** What a step of a recording whose transcript failed offers instead (#170): the sound, the model answer. */
export function WithoutTranscript({ model, recording }: { model: string[]; recording: number }) {
  const t = useTranslations('ExamSpeakingPractice.local')
  const locale = useLocale()
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('failedHint')}</p>
      <audio aria-label={t('yourRecording')} controls src={`/${locale}${examPath('dtz-b1', 'practise', 'speaking', 'recordings', recording)}`} />
      <ModelAnswer lines={model} />
    </div>
  )
}
