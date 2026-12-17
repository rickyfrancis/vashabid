'use client'

import { useEffect, useState } from 'react'

import { back, beginRun, next, pause, start, timeLeft, type SpeakingPart, type SpeakingRun } from './run'

/** How often the clock on the page is drawn. What it shows comes from the time of day. */
const TICK_MS = 250

/** The run of one speaking task on this page; null before it has begun. */
export function useSpeakingRun(part: SpeakingPart) {
  const [run, setRun] = useState<null | SpeakingRun>(null)
  const [now, setNow] = useState(0)
  const isRunning = run !== null && run.runningSince !== null

  useEffect(() => {
    if (!isRunning) return
    const look = () => setNow(Date.now())
    const timer = setInterval(look, TICK_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [isRunning])

  const change = (step: (run: SpeakingRun, now: number) => SpeakingRun) => () => {
    const at = Date.now()
    setNow(at)
    setRun((current) => current && step(current, at))
  }

  return {
    back: change(back),
    begin: () => setRun(beginRun(part)),
    end: () => setRun(null),
    isRunning,
    left: run ? timeLeft(run, now) : 0,
    next: change(next),
    pause: change(pause),
    run,
    start: change(start),
  }
}
