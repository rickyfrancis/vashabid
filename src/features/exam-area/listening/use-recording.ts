'use client'

import { useEffect, useState } from 'react'

export type Recording = { kind: 'failed' } | { kind: 'loading' } | { kind: 'ready'; src: string }

/**
 * The recording of an attempt, loaded whole before it can be played (#146): a slow connection never stops it half-way,
 * which under exam conditions could not be made good. Not at all when `wanted` is false.
 */
export function useRecording(url: string, wanted: boolean): { recording: Recording; retry: () => void } {
  const [recording, setRecording] = useState<Recording>({ kind: 'loading' })
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!wanted) return
    let src: null | string = null
    let over = false
    fetch(url, { cache: 'no-store', redirect: 'manual' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Answered with ${response.status}`)
        const sound = await response.blob()
        if (over) return
        src = URL.createObjectURL(sound)
        setRecording({ kind: 'ready', src })
      })
      .catch(() => !over && setRecording({ kind: 'failed' }))
    return () => {
      over = true
      if (src) URL.revokeObjectURL(src)
    }
  }, [url, wanted, round])

  return {
    recording,
    retry: () => {
      setRecording({ kind: 'loading' })
      setRound((count) => count + 1)
    },
  }
}
