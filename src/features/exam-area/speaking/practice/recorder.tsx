'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { useOutbox } from '@/features/installable-app/outbox-context'
import type { RecordingPayload } from '@/features/installable-app/outbox/browser-outbox'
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
  const app = useOutbox()
  const outboxText = useTranslations('InstallableApp.outbox')
  const locale = useLocale()
  const clockTime = useClockTime()
  const [problem, setProblem] = useState<MicrophoneFailure | null | SpokenSendFailure>(null)
  const [sending, setSending] = useState<'idle' | 'sending'>('idle')
  const [told, setTold] = useState<null | number>(null)
  // The recording that waits for the server, with its take.
  const waiting = useRef<null | { recording: Recording; take: string }>(null)
  const [isWaiting, setIsWaiting] = useState(false)
  /** The recording that waits in the outbox of the app, on this device, and whether it has arrived since. */
  const [inOutbox, setInOutbox] = useState<{ sent: boolean } | null>(null)
  const taskKey = `${answer}:${kind}:${index}`
  // Whether one is waiting there: set before it is put in, so that a send that comes first is not missed.
  const isInOutbox = useRef(false)
  const onSentRef = useRef(onSent)
  useEffect(() => void (onSentRef.current = onSent))
  useEffect(() => {
    if (!app) return
    return app.outbox.onSent((item) => {
      if (!isInOutbox.current || item.account !== app.account || item.task !== taskKey) return
      isInOutbox.current = false
      setInOutbox({ sent: true })
      void onSentRef.current()
    })
  }, [app, taskKey])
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
    // Without a connection the app keeps it on this device and sends it when there is one; the same take, so once.
    if (result === 'lost-connection' && app) {
      const { blob, seconds } = { blob: kept.recording.blob, seconds: kept.recording.seconds }
      const payload: RecordingPayload = { answer, blob, index, kind, locale, seconds, take: kept.take }
      isInOutbox.current = true
      try {
        await app.outbox.add({ account: app.account, kind: 'recording', payload, task: taskKey })
      } catch {
        // No room or no storage on this device: it stays in the page, to be sent again by hand, as without the app.
        isInOutbox.current = false
        return setProblem(result)
      }
      waiting.current = null
      setIsWaiting(false)
      // The outbox may have sent it already.
      setInOutbox((now) => (now?.sent ? now : { sent: false }))
      return
    }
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
    // What waits in the outbox stays there and is still sent.
    setInOutbox(null)
    start()
  }

  const status = phase === 'asking' ? t('record.asking') : phase === 'recording' ? (told === null ? t('record.recording') : t('record.time', { limit: clockTime(MAX_SAMPLE_SECONDS), time: clockTime(told) })) : sending === 'sending' ? t('record.sending') : ''
  const isProblemOfMicrophone = problem !== null && ['insecure', 'microphone-busy', 'microphone-missing', 'microphone-refused', 'nothing-recorded'].includes(problem)

  return (
    <div className="space-y-3">
      <UnsavedGuard active={phase === 'recording' || isWaiting} what="recording" />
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
      {inOutbox ? (
        <p className="font-semibold leading-7 text-foreground" role="status">{inOutbox.sent ? outboxText('sent') : outboxText('saved')}</p>
      ) : null}
      {problem ? (
        <p className="font-semibold leading-7 text-error dark:text-accent-300" role="alert">
          {isProblemOfMicrophone ? microphone(problem as MicrophoneFailure) : t(`send.${problem as SpokenSendFailure}`)}
        </p>
      ) : null}
    </div>
  )
}
