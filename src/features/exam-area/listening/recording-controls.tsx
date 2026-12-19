'use client'

import { Clock, Pause, Play, Rewind, RotateCcw, Snail } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, type ReactNode } from 'react'

import { buttonClass } from '@/components/ds'
import { clockOf } from '../item-tasks/clock'
import { BACK_SECONDS, Loading, positionOf, useExamRecording, usePracticeRecording, type Phase } from './player'

/** The recording for practice as `PracticePlayer` plays it, in the new design. */
export function PracticeControls({ seconds, url }: { seconds: number; url: string }) {
  const t = useTranslations('ExamListening')
  const { audio, isPlaying, isSlower, play, recording, retry, said, setIsPlaying, setIsSlower, setSaid } = usePracticeRecording(url)
  const second = buttonClass({ variant: 'secondary' })

  if (recording.kind !== 'ready') {
    // The controls' room is kept while the recording loads, so that nothing below moves when they come.
    return (
      <div className="ds-pl-room">
        <div aria-hidden="true" className="ds-pl-controls">
          {['play', 'back', 'again', 'slower', 'howFar'].map((control) => <span className={second} key={control} />)}
        </div>
        <Loading onRetry={retry} recording={recording.kind} />
      </div>
    )
  }
  return (
    <div className="ds-pl-audio">
      <audio onEnded={() => setIsPlaying(false)} onPause={() => setIsPlaying(false)} onPlay={() => setIsPlaying(true)} preload="auto" ref={audio} src={recording.src} />
      <div className="ds-pl-controls">
        <button className={buttonClass({ block: true, size: 'lg' })} onClick={isPlaying ? () => audio.current?.pause() : play} type="button">
          {isPlaying ? <Pause aria-hidden="true" size={18} /> : <Play aria-hidden="true" size={18} />}
          {t(isPlaying ? 'pause' : 'play')}
        </button>
        <button
          className={second}
          onClick={() => {
            if (audio.current) audio.current.currentTime = Math.max(0, audio.current.currentTime - BACK_SECONDS)
          }}
          type="button"
        >
          <Rewind aria-hidden="true" size={18} />
          {t('back')}
        </button>
        <button
          className={second}
          onClick={() => {
            if (!audio.current) return
            audio.current.currentTime = 0
            play()
          }}
          type="button"
        >
          <RotateCcw aria-hidden="true" size={18} />
          {t('again')}
        </button>
        <button aria-pressed={isSlower} className={isSlower ? buttonClass() : second} onClick={() => setIsSlower(!isSlower)} type="button">
          <Snail aria-hidden="true" size={18} />
          {t('slower')}
        </button>
        <button className={second} onClick={() => setSaid(t('position', { at: positionOf(audio.current?.currentTime ?? 0), length: clockOf(seconds * 1000) }))} type="button">
          <Clock aria-hidden="true" size={18} />
          {t('howFar')}
        </button>
      </div>
      <p aria-live="polite" className="ds-sr-only" role="status">{said}</p>
      {said ? <p aria-hidden="true" className="ds-t-meta ds-num">{said}</p> : null}
    </div>
  )
}

/**
 * As much room as the tallest turn of the exam takes, so that the questions stay where they are as the turns change.
 * The sizers' words are drawn by the style sheet, so that they stand nowhere in the page's text.
 */
export function ExamRoom({ children }: { children: ReactNode }) {
  const t = useTranslations('ExamListening')
  return (
    <div className="ds-pl-room">
      <div aria-hidden="true" className="ds-pl-audio ds-pl-sizer">
        <p className="ds-pl-said" data-sizes={t('pressPlay')} />
        <span className={buttonClass({ block: true, size: 'lg' })} />
        <p className="ds-t-meta" data-sizes={t('once')} />
      </div>
      <div aria-hidden="true" className="ds-pl-audio ds-pl-sizer">
        <p className="ds-pl-said ds-num" data-sizes={t('reading', { time: '0:00' })} />
        <p className="ds-t-meta" data-sizes={t('readingHint')} />
        <p className="ds-pl-said ds-num" data-sizes={t('startsIn', { seconds: 10 })} />
      </div>
      {children}
    </div>
  )
}

/** The recording under exam conditions as `ExamPlayer` plays it, in the new design. */
export function ExamControls({ onEnded, onPlay, onRefused, phase, readingLeft, url }: {
  onEnded: () => void
  onPlay: () => void
  /** Told while the recording waits for a press, because the browser did not start it. */
  onRefused: (waiting: boolean) => void
  phase: Phase
  readingLeft: number
  url: string
}) {
  const t = useTranslations('ExamListening')
  const { audio, recording, refused, retry, startsSoon } = useExamRecording({ onPlay, phase, readingLeft, url })
  const said =
    phase === 'played' ? t('played') : phase === 'playing' ? t('playing') : phase === 'ready' && recording.kind === 'ready' ? t(refused ? 'pressPlay' : 'playNow') : phase === 'ready' && recording.kind === 'loading' ? t('loading') : ''
  const waiting = refused && phase === 'ready'
  useEffect(() => {
    onRefused(waiting)
    return () => onRefused(false)
  }, [onRefused, waiting])
  return (
    <ExamRoom>
      <div className="ds-pl-audio">
        {phase !== 'played' && recording.kind === 'ready' ? (
          <audio
            onEnded={onEnded}
            // Paused by the device itself, as by a call: it goes on where it was, as far as the browser lets it.
            onPause={(event) => !event.currentTarget.ended && phase === 'playing' && void event.currentTarget.play().catch(() => {})}
            preload="auto"
            ref={audio}
            src={recording.src}
          />
        ) : null}
        <p className={said ? 'ds-pl-said' : 'ds-sr-only'} role="status">{said}</p>
        {phase === 'reading' ? (
          <div>
            <p className="ds-pl-said ds-num">{t('reading', { time: clockOf(readingLeft) })}</p>
            <p className="ds-t-meta">{recording.kind === 'ready' ? t('readingHint') : t('loading')}</p>
            {startsSoon ? <p aria-hidden="true" className="ds-pl-said ds-num">{t('startsIn', { seconds: Math.max(1, Math.ceil(readingLeft / 1000)) })}</p> : null}
          </div>
        ) : null}
        <p className="ds-sr-only" data-testid="starts-soon" role="status">{startsSoon ? t('startsSoon') : ''}</p>
        {phase === 'ready' && recording.kind === 'failed' ? <Loading onRetry={retry} recording="failed" /> : null}
        {phase === 'ready' && recording.kind === 'ready' ? (
          <>
            <button
              className={buttonClass({ block: true, size: 'lg' })}
              onClick={() => {
                onPlay()
                void audio.current?.play().catch(() => {})
              }}
              type="button"
            >
              <Play aria-hidden="true" size={18} />
              {t('play')}
            </button>
            <p className="ds-t-meta">{t('once')}</p>
          </>
        ) : null}
      </div>
    </ExamRoom>
  )
}
