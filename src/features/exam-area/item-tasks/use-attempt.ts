'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { isSessionEnded } from '@/lib/private-installation/session-ended'
import type { GivenAnswers } from './rules'
import type { SavedAnswers } from './types'

export type Sending = 'failed' | 'saved' | 'saving' | 'signed-out'
export type Ending = 'failed' | 'no' | 'running' | 'signed-out'

const TICK_MS = 250
const RETRY_MS = 3000

/**
 * An open attempt on this page (#139). Every answer goes to the server as it is given; what did not get there stays here
 * and is sent again. The server holds the time: it says how much is left when the page opens, with every answer and when
 * somebody comes back to the page. At the end the attempt is handed in, again and again until that has worked.
 */
export function useAttempt({ answers: kept, finish, id, msLeft, onEnded, save }: {
  answers: GivenAnswers
  finish: (id: number, unsaved: GivenAnswers) => Promise<boolean>
  id: number
  msLeft: null | number
  /** It was finished elsewhere, or is not there any more. */
  onEnded: () => void
  save: (id: number, unsaved: GivenAnswers) => Promise<SavedAnswers>
}) {
  const [answers, setAnswers] = useState(kept)
  const [sending, setSending] = useState<Sending>('saved')
  const [ending, setEnding] = useState<Ending>('no')
  const [left, setLeft] = useState(msLeft)
  const unsaved = useRef<GivenAnswers>({})
  const endsAt = useRef<null | number>(null)
  const isSending = useRef(false)
  const isEnding = useRef(false)
  const lastTry = useRef(-Infinity)

  async function send() {
    // The one on its way takes along what came meanwhile.
    if (isSending.current || isEnding.current) return
    isSending.current = true
    try {
      do {
        const sent = { ...unsaved.current }
        // Counted from before the request, so that this page never believes it has more time than the server gives.
        const asked = Date.now()
        const result = await save(id, sent)
        if (result.kind !== 'open') return onEnded()
        for (const [item, answer] of Object.entries(sent)) if (unsaved.current[item] === answer) delete unsaved.current[item]
        endsAt.current = result.msLeft === null ? null : asked + result.msLeft
        setAnswers({ ...result.answers, ...unsaved.current })
      } while (Object.keys(unsaved.current).length > 0)
      setSending('saved')
    } catch (error) {
      setSending(isSessionEnded(error) ? 'signed-out' : 'failed')
    } finally {
      isSending.current = false
    }
  }

  async function end() {
    if (isEnding.current) return
    isEnding.current = true
    lastTry.current = Date.now()
    setEnding('running')
    try {
      if (!(await finish(id, { ...unsaved.current }))) onEnded()
    } catch (error) {
      setEnding(isSessionEnded(error) ? 'signed-out' : 'failed')
      isEnding.current = false
    }
  }

  const sync = useEffectEvent(() => void send())
  const look = useEffectEvent(() => {
    if (endsAt.current === null) return
    const now = Date.now()
    setLeft(Math.max(0, endsAt.current - now))
    if (endsAt.current <= now && now - lastTry.current >= RETRY_MS) void end()
  })

  const hasClock = msLeft !== null
  useEffect(() => {
    if (msLeft !== null) endsAt.current = Date.now() + msLeft
    // A page out of the browser's memory may know old answers and an old time.
    sync()
    const comeBack = () => document.visibilityState === 'visible' && sync()
    document.addEventListener('visibilitychange', comeBack)
    window.addEventListener('online', sync)
    return () => {
      document.removeEventListener('visibilitychange', comeBack)
      window.removeEventListener('online', sync)
    }
  }, [msLeft])

  useEffect(() => {
    if (!hasClock) return
    const timer = setInterval(look, TICK_MS)
    return () => clearInterval(timer)
  }, [hasClock])

  const mustRetry = sending === 'failed' || sending === 'signed-out'
  useEffect(() => {
    if (!mustRetry) return
    const timer = setInterval(sync, RETRY_MS)
    return () => clearInterval(timer)
  }, [mustRetry])

  return {
    answer(index: number, answer: null | string) {
      unsaved.current[index] = answer
      setAnswers((current) => ({ ...current, [index]: answer }))
      if (!mustRetry) setSending('saving')
      void send()
    },
    answers,
    end: () => void end(),
    ending,
    isTimeUp: left === 0,
    left,
    sending,
  }
}
