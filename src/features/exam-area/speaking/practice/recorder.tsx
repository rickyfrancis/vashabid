'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { MAX_SAMPLE_SECONDS } from '@/features/voice-samples/steps'
import { useRecording, type MicrophoneFailure, type Recording } from '@/features/voice-samples/use-recording'
import { useClockTime } from '@/features/voice-samples/voice-samples'
import { UnsavedGuard } from '../../player/unsaved-guard'
import { sendSpokenRecording, type SpokenSendFailure } from './send'
import type { RecordingKind } from './states'

/** The page's name for one recording: sent again, the server keeps it once. */
const newTake = () => `take-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/**
 * Records one answer, or one better sentence said again, and sends it. The recording stays in the page until the server
 * has it: a lost connection loses nothing, and the same take is sent again. The clock is on the screen; a screen reader
 * hears that the recording started or ended, and the time only when the learner asks.
 */
export function SpokenRecorder({ answer, createRecorder, index, kind, onSent, startLabel }: {
  answer: number
  createRecorder: () => AttemptRecorder
  index: number
  kind: RecordingKind
  onSent: () => Promise<void> | void
  startLabel: string
}) {
  const t = useTranslations('ExamSpeakingPractice')
  const microphone = useTranslations('VoiceSamples.notices')
  const locale = useLocale()
  const clockTime = useClockTime()
  const [problem, setProblem] = useState<MicrophoneFailure | null | SpokenSendFailure>(null)
  const [sending, setSending] = useState<'idle' | 'sending'>('idle')
  const [told, setTold] = useState<null | number>(null)
  // The recording that waits for the server, with its take.
  const waiting = useRef<null | { recording: Recording; take: string }>(null)
  const [isWaiting, setIsWaiting] = useState(false)
  const { elapsed, phase, start, stop } = useRecording(createRecorder, setProblem, (recording) => {
    // A finished recording is sent at once.
    waiting.current = { recording, take: newTake() }
    setIsWaiting(true)
    void send()
  })

  async function send() {
    const kept = waiting.current
    if (!kept) return
    setSending('sending')
    setProblem(null)
    const result = await sendSpokenRecording({ answer, index, kind, locale, recording: kept.recording.blob, seconds: kept.recording.seconds, take: kept.take })
    setSending('idle')
    if (typeof result === 'string') return setProblem(result)
    waiting.current = null
    setIsWaiting(false)
    await onSent()
  }

  const begin = () => {
    setProblem(null)
    setTold(null)
    waiting.current = null
    setIsWaiting(false)
    start()
  }

  const status = phase === 'asking' ? t('record.asking') : phase === 'recording' ? (told === null ? t('record.recording') : t('record.time', { limit: clockTime(MAX_SAMPLE_SECONDS), time: clockTime(told) })) : sending === 'sending' ? t('record.sending') : ''
  const isProblemOfMicrophone = problem !== null && ['insecure', 'microphone-busy', 'microphone-missing', 'microphone-refused', 'nothing-recorded'].includes(problem)

  return (
    <div className="space-y-3">
      <UnsavedGuard active={phase === 'recording' || isWaiting} />
      <p className="font-semibold text-foreground" role="status">{status}</p>
      {phase === 'recording' ? (
        <>
          <p aria-hidden="true" className="text-3xl font-semibold tabular-nums text-foreground">{t('record.time', { limit: clockTime(MAX_SAMPLE_SECONDS), time: clockTime(elapsed) })}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={stop} size="lg">{t('record.stop')}</Button>
            <Button onClick={() => setTold(elapsed)} size="lg" variant="secondary">{t('record.tellTime')}</Button>
          </div>
        </>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button disabled={phase === 'asking' || sending === 'sending'} onClick={begin} size="lg" variant={isWaiting ? 'secondary' : undefined}>{startLabel}</Button>
          {isWaiting && problem && !isProblemOfMicrophone ? <Button disabled={sending === 'sending'} onClick={send} size="lg">{t('record.sendAgain')}</Button> : null}
        </div>
      )}
      {problem ? (
        <p className="font-semibold leading-7 text-error dark:text-accent-300" role="alert">
          {isProblemOfMicrophone ? microphone(problem as MicrophoneFailure) : t(`send.${problem as SpokenSendFailure}`)}
        </p>
      ) : null}
    </div>
  )
}
