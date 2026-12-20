'use client'

import { Clock, Pause, Play, RotateCcw, Rewind, Snail } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { clockOf } from '../item-tasks/clock'
import { useScreenOn } from '../speaking/use-screen-on'
import { useRecording } from './use-recording'

export const BACK_SECONDS = 5
const SLOWER = 0.75

/** `1:05`, the second that has begun not counted yet. */
export const positionOf = (seconds: number) => clockOf(Math.floor(seconds) * 1000)

/** What practising with a recording needs: it loads it, plays it and keeps the screen on. */
export function usePracticeRecording(url: string) {
  const { recording, retry } = useRecording(url, true)
  const audio = useRef<HTMLAudioElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isSlower, setIsSlower] = useState(false)
  const [said, setSaid] = useState('')
  useScreenOn(isPlaying)

  useEffect(() => {
    if (!audio.current) return
    audio.current.preservesPitch = true
    audio.current.playbackRate = isSlower ? SLOWER : 1
  }, [isSlower, recording])

  const play = () => void audio.current?.play().catch(() => setIsPlaying(false))
  return { audio, isPlaying, isSlower, play, recording, retry, said, setIsPlaying, setIsSlower, setSaid }
}

/**
 * The recording for practice (#146): to play and pause, go back 5 seconds, from the start, and slower. How far it is comes
 * when asked for, not every second. The screen stays on while it plays.
 */
export function PracticePlayer({ seconds, url }: { seconds: number; url: string }) {
  const t = useTranslations('ExamListening')
  const { audio, isPlaying, isSlower, play, recording, retry, said, setIsPlaying, setIsSlower, setSaid } = usePracticeRecording(url)
  const status = <p aria-live="polite" className="sr-only" role="status">{said}</p>

  if (recording.kind !== 'ready') return <Loading onRetry={retry} recording={recording.kind} />
  return (
    <div className="space-y-2">
      <audio onEnded={() => setIsPlaying(false)} onPause={() => setIsPlaying(false)} onPlay={() => setIsPlaying(true)} preload="auto" ref={audio} src={recording.src} />
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {isPlaying ? (
          <Button className="col-span-2" onClick={() => audio.current?.pause()} size="lg">
            <Pause aria-hidden="true" size={18} />
            {t('pause')}
          </Button>
        ) : (
          <Button className="col-span-2" onClick={play} size="lg">
            <Play aria-hidden="true" size={18} />
            {t('play')}
          </Button>
        )}
        <Button
          onClick={() => {
            if (audio.current) audio.current.currentTime = Math.max(0, audio.current.currentTime - BACK_SECONDS)
          }}
          size="md"
          variant="secondary"
        >
          <Rewind aria-hidden="true" size={18} />
          {t('back')}
        </Button>
        <Button
          onClick={() => {
            if (!audio.current) return
            audio.current.currentTime = 0
            play()
          }}
          size="md"
          variant="secondary"
        >
          <RotateCcw aria-hidden="true" size={18} />
          {t('again')}
        </Button>
        <Button aria-pressed={isSlower} onClick={() => setIsSlower(!isSlower)} size="md" variant={isSlower ? 'primary' : 'secondary'}>
          <Snail aria-hidden="true" size={18} />
          {t('slower')}
        </Button>
        <Button onClick={() => setSaid(t('position', { at: positionOf(audio.current?.currentTime ?? 0), length: clockOf(seconds * 1000) }))} size="md" variant="secondary">
          <Clock aria-hidden="true" size={18} />
          {t('howFar')}
        </Button>
      </div>
      {status}
      {said ? <p aria-hidden="true" className="text-sm tabular-nums text-muted">{said}</p> : null}
    </div>
  )
}

/** From when the time to read says that the recording is about to start (#170). */
const COUNT_DOWN_MS = 5000

/** The page tells the server that the recording begins: under exam conditions it plays once. */
export type Phase = 'played' | 'playing' | 'ready' | 'reading'

/**
 * The recording under exam conditions as a page plays it: loaded before, started by itself when the time to read is over,
 * and not to be stopped by the keys of a headset.
 */
export function useExamRecording({ onPlay, phase, readingLeft, url }: { onPlay: () => void; phase: Phase; readingLeft: number; url: string }) {
  const { recording, retry } = useRecording(url, phase !== 'played')
  const audio = useRef<HTMLAudioElement>(null)
  useScreenOn(phase === 'playing')

  // Under exam conditions the recording starts by itself when the time to read is over (#170). Only a page that was
  // reading starts it: one that is opened after that time shows the button. Where the browser does not play without a
  // tap, the button stays, and nothing is said to have been played.
  const wasReading = useRef(false)
  const [refused, setRefused] = useState(false)
  const played = useRef(onPlay)
  useEffect(() => {
    played.current = onPlay
    if (phase === 'reading') wasReading.current = true
  })
  useEffect(() => {
    if (phase !== 'ready' || recording.kind !== 'ready' || !wasReading.current) return
    let over = false
    audio.current?.play().then(
      () => {
        if (!over) played.current()
      },
      () => {
        if (!over) setRefused(true)
      },
    )
    return () => {
      over = true
    }
  }, [phase, recording.kind])
  const startsSoon = phase === 'reading' && recording.kind === 'ready' && readingLeft <= COUNT_DOWN_MS

  // The keys of a headset or the lock screen do not stop it or go back either.
  useEffect(() => {
    if (phase !== 'playing' || !('mediaSession' in navigator)) return
    const actions: MediaSessionAction[] = ['pause', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']
    for (const action of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, () => {})
      } catch {
        // Not every browser knows every action.
      }
    }
    return () => {
      for (const action of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null)
        } catch {
          // As above.
        }
      }
    }
  }, [phase])

  return { audio, recording, refused, retry, startsSoon }
}

/**
 * The recording under exam conditions (#146): first the time to read the items, then one tap plays it once, with nothing
 * to stop it or go back. Nothing more is loaded once it has played.
 */
export function ExamPlayer({ onPlay, phase, readingLeft, url, onEnded }: {
  onEnded: () => void
  onPlay: () => void
  phase: Phase
  readingLeft: number
  url: string
}) {
  const t = useTranslations('ExamListening')
  const { audio, recording, refused, retry, startsSoon } = useExamRecording({ onPlay, phase, readingLeft, url })

  const sound =
    phase !== 'played' && recording.kind === 'ready' ? (
      <audio
        onEnded={onEnded}
        // Paused by the device itself, as by a call: it goes on where it was, as far as the browser lets it.
        onPause={(event) => !event.currentTarget.ended && phase === 'playing' && void event.currentTarget.play().catch(() => {})}
        preload="auto"
        ref={audio}
        src={recording.src}
      />
    ) : null
  // Each turn of the exam in one place a screen reader reads out when it changes; the clock is not in it.
  const said =
    phase === 'played' ? t('played') : phase === 'playing' ? t('playing') : phase === 'ready' && recording.kind === 'ready' ? t(refused ? 'pressPlay' : 'playNow') : phase === 'ready' && recording.kind === 'loading' ? t('loading') : ''
  return (
    <div className="space-y-2">
      {sound}
      <p className={said ? (phase === 'ready' && recording.kind === 'loading' ? 'text-muted' : 'font-semibold text-foreground') : 'sr-only'} role="status">
        {said}
      </p>
      {phase === 'reading' ? (
        <div className="space-y-1">
          <p className="font-semibold tabular-nums text-foreground">{t('reading', { time: clockOf(readingLeft) })}</p>
          <p className="text-sm text-muted">{recording.kind === 'ready' ? t('readingHint') : t('loading')}</p>
          {startsSoon ? (
            <p aria-hidden="true" className="font-semibold tabular-nums text-foreground">{t('startsIn', { seconds: Math.max(1, Math.ceil(readingLeft / 1000)) })}</p>
          ) : null}
        </div>
      ) : null}
      <p className="sr-only" data-testid="starts-soon" role="status">{startsSoon ? t('startsSoon') : ''}</p>
      {phase === 'ready' && recording.kind === 'failed' ? <Loading onRetry={retry} recording="failed" /> : null}
      {phase === 'ready' && recording.kind === 'ready' ? (
        <>
          <Button
            onClick={() => {
              onPlay()
              void audio.current?.play().catch(() => {})
            }}
            size="lg"
          >
            <Play aria-hidden="true" size={18} />
            {t('play')}
          </Button>
          <p className="text-sm text-muted">{t('once')}</p>
        </>
      ) : null}
    </div>
  )
}

export function Loading({ onRetry, recording }: { onRetry: () => void; recording: 'failed' | 'loading' }) {
  const t = useTranslations('ExamListening')
  if (recording === 'loading') return <p className="text-muted" role="status">{t('loading')}</p>
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('loadFailed')}</p>
      <Button onClick={onRetry} variant="secondary">{t('retry')}</Button>
    </div>
  )
}
