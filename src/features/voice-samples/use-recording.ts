import { useEffect, useRef, useState } from 'react'

import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { MAX_SAMPLE_SECONDS } from './steps'

export interface Recording {
  blob: Blob
  seconds: number
  /** It ended because the time was over. */
  stoppedAtLimit: boolean
  url: string
}

export type MicrophoneFailure = 'insecure' | 'microphone-missing' | 'microphone-refused' | 'nothing-recorded'

/**
 * One recording at a time, with the recorder of shadowing (#87). A recording
 * stays until another is finished, and is gone with the page. The microphone
 * is off whenever nothing is recorded, also when the learner leaves.
 */
export function useRecording(createRecorder: () => AttemptRecorder, onFail: (reason: MicrophoneFailure) => void) {
  const [recorder] = useState(createRecorder)
  const [phase, setPhase] = useState<'asking' | 'idle' | 'recording'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [recording, setRecording] = useState<null | Recording>(null)
  const limit = useRef<number | undefined>(undefined)

  useEffect(() => {
    const leave = () => {
      window.clearTimeout(limit.current)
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

  const start = () => {
    let startedAt = 0
    let stoppedAtLimit = false
    setPhase('asking')
    setElapsed(0)
    recorder.start({
      onFail: (reason) => {
        setPhase('idle')
        if (reason === 'refused') onFail('microphone-refused')
        else onFail(window.isSecureContext ? 'microphone-missing' : 'insecure')
      },
      onStart: () => {
        startedAt = Date.now()
        limit.current = window.setTimeout(() => {
          stoppedAtLimit = true
          recorder.stop()
        }, MAX_SAMPLE_SECONDS * 1000)
        setPhase('recording')
      },
      onStop: (blob) => {
        window.clearTimeout(limit.current)
        setPhase('idle')
        if (blob.size === 0) return onFail('nothing-recorded')
        const seconds = Math.round((Date.now() - startedAt) / 1000)
        setRecording({ blob, seconds, stoppedAtLimit, url: URL.createObjectURL(blob) })
      },
    })
  }

  useEffect(() => {
    if (phase !== 'recording') return
    const since = Date.now()
    const timer = window.setInterval(() => setElapsed(Math.min(MAX_SAMPLE_SECONDS, Math.floor((Date.now() - since) / 1000))), 250)
    return () => window.clearInterval(timer)
  }, [phase])

  return { elapsed, phase, recording, start, stop: () => recorder.stop() }
}
