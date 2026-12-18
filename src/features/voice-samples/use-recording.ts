import { useEffect, useRef, useState } from 'react'

import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { MAX_SAMPLE_SECONDS } from './steps'

export interface Recording {
  blob: Blob
  /** What ended it: the time was over, the page was no longer in view, or the learner (or the microphone). */
  ended: 'away' | 'limit' | 'stopped'
  /** The time that was recorded, at most the limit. */
  seconds: number
  url: string
}

export type MicrophoneFailure = 'insecure' | 'microphone-busy' | 'microphone-missing' | 'microphone-refused' | 'nothing-recorded'

const TICK_MS = 250
/** In view, the clock ticks far more often. After a longer gap the device was asleep, and recorded nothing. */
const LONGEST_TICK_MS = 1000

/**
 * One recording at a time, with the recorder of shadowing (#87). A recording
 * stays until another is finished, and is gone with the page. The microphone
 * is off whenever nothing is recorded, also when the learner leaves: out of
 * view, phones record silence or nothing, and a call takes the microphone.
 */
export function useRecording(
  createRecorder: () => AttemptRecorder,
  onFail: (reason: MicrophoneFailure) => void,
  /** Each finished recording, as it is finished. */
  onRecorded?: (recording: Recording) => void,
) {
  const [recorder] = useState(createRecorder)
  const [phase, setPhase] = useState<'asking' | 'idle' | 'recording'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [recording, setRecording] = useState<null | Recording>(null)
  const clock = useRef<number | undefined>(undefined)

  useEffect(() => {
    const leave = () => {
      window.clearInterval(clock.current)
      recorder.cancel()
      setPhase('idle')
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [recorder])

  const url = recording?.url
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  // While the learner speaks nobody touches the phone: without this its screen goes dark and the recording ends.
  useEffect(() => {
    if (phase !== 'recording') return
    const lock = navigator.wakeLock?.request('screen').catch(() => null)
    return () => void lock?.then((held) => held?.release()).catch(() => {})
  }, [phase])

  const end = useRef<(how: Recording['ended']) => void>(() => {})
  useEffect(() => {
    if (phase !== 'recording') return
    const look = () => {
      if (document.visibilityState === 'hidden') end.current('away')
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [phase])

  const start = () => {
    let recorded = 0
    let counted = 0
    let ended: Recording['ended'] = 'stopped'
    const count = () => {
      const now = Date.now()
      recorded = Math.min(MAX_SAMPLE_SECONDS * 1000, recorded + Math.min(LONGEST_TICK_MS, Math.max(0, now - counted)))
      counted = now
    }
    window.clearInterval(clock.current)
    setPhase('asking')
    setElapsed(0)
    recorder.start({
      onFail: (reason) => {
        setPhase('idle')
        if (reason === 'refused') onFail('microphone-refused')
        else if (reason === 'busy') onFail('microphone-busy')
        else onFail(window.isSecureContext ? 'microphone-missing' : 'insecure')
      },
      onStart: () => {
        counted = Date.now()
        end.current = (how) => {
          window.clearInterval(clock.current)
          count()
          ended = how
          recorder.stop()
        }
        clock.current = window.setInterval(() => {
          count()
          setElapsed(Math.floor(recorded / 1000))
          if (recorded >= MAX_SAMPLE_SECONDS * 1000) end.current('limit')
        }, TICK_MS)
        setPhase('recording')
        // The question for the microphone can be answered when the learner is somewhere else already.
        if (document.visibilityState === 'hidden') end.current('away')
      },
      onStop: (blob) => {
        window.clearInterval(clock.current)
        setPhase('idle')
        if (blob.size === 0) return onFail('nothing-recorded')
        count()
        const finished = { blob, ended, seconds: Math.round(recorded / 1000), url: URL.createObjectURL(blob) }
        setRecording(finished)
        onRecorded?.(finished)
      },
    })
  }

  return { elapsed, phase, recording, start, stop: () => end.current('stopped') }
}
