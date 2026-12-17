'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { GRACE_MS, type GivenAnswers } from './rules'
import type { AttemptReply } from './types'

/** What is known of the answers on the page; the last three are why the server refuses them. */
export type Sending = 'failed' | 'gone' | 'saved' | 'saving' | 'signed-out' | 'switched-off'
export type Ending = 'failed' | 'no' | 'running'

const TICK_MS = 250
const RETRY_MS = 3000

/**
 * An open attempt on this page (#139). Every answer goes to the server as it is given; what did not get there stays here
 * and is sent again. The server holds the time: it says how much is left when the page opens, with every answer and when
 * somebody comes back to the page. At the end the attempt is handed in, again and again until that has worked.
 *
 * One request is on its way at a time. `ask` has to give it up when its signal says so.
 */
export function useAttempt<Result>({ answers: kept, ask, msLeft, onResult, onTimed }: {
  answers: GivenAnswers
  /** Sends answers, with `end` to hand in. */
  ask: (answers: GivenAnswers, end: boolean, signal: AbortSignal) => Promise<AttemptReply<Result>>
  msLeft: null | number
  /** `sent`: the answers given here that the server had not confirmed. They may be in the result or not. */
  onResult: (result: Result, sent: GivenAnswers) => void
  /** Another window has begun it under exam conditions. */
  onTimed: () => void
}) {
  const [answers, setAnswers] = useState(kept)
  const [sending, setSending] = useState<Sending>('saved')
  const [ending, setEnding] = useState<Ending>('no')
  const [left, setLeft] = useState(msLeft)
  const [tooLate, setTooLate] = useState<null | number>(null)
  const unsaved = useRef<GivenAnswers>({})
  /** The newest answers to items of requests that were given up: such a request may still arrive, after a newer one. */
  const doubtful = useRef<GivenAnswers>({})
  const request = useRef<{ controller: AbortController; isEnd: boolean } | null>(null)
  const retryAtOnce = useRef(false)
  const endsAt = useRef<null | number>(null)
  const lastEnd = useRef(-Infinity)

  const unconfirmed = () => ({ ...doubtful.current, ...unsaved.current })

  /** Null when another request has taken the place of this one. */
  async function exchange(sent: GivenAnswers, isEnd: boolean): Promise<'failed' | AttemptReply<Result> | null> {
    request.current?.controller.abort()
    const mine = { controller: new AbortController(), isEnd }
    request.current = mine
    retryAtOnce.current = false
    let reply: 'failed' | AttemptReply<Result>
    try {
      reply = await ask(sent, isEnd, mine.controller.signal)
    } catch {
      reply = 'failed'
      for (const item of Object.keys(sent)) doubtful.current[item] = unconfirmed()[item] ?? sent[item]
    }
    if (request.current !== mine) return null
    request.current = null
    return reply
  }

  async function send(): Promise<void> {
    if (request.current) return
    const sent = { ...unsaved.current }
    // Counted from before the request, so that this page never believes it has more time than the server gives.
    const asked = Date.now()
    const reply = await exchange(sent, false)
    if (reply === null) return
    if (reply === 'failed') {
      if (retryAtOnce.current) return send()
      return setSending('failed')
    }
    // Too late, or handed in from another window.
    if (reply.kind === 'finished' || reply.kind === 'result') return end()
    if (reply.kind !== 'open') return setSending(reply.kind)

    for (const [item, answer] of Object.entries(sent)) if (unsaved.current[item] === answer) delete unsaved.current[item]
    for (const [item, answer] of Object.entries(doubtful.current)) if ((reply.answers[item] ?? null) !== answer) unsaved.current[item] = answer
    endsAt.current = reply.msLeft === null ? null : asked + reply.msLeft
    setAnswers({ ...reply.answers, ...unsaved.current })
    if (reply.msLeft !== null && msLeft === null) onTimed()
    if (Object.keys(unsaved.current).length > 0) return send()
    setSending('saved')
  }

  async function end(): Promise<void> {
    if (request.current?.isEnd) return
    lastEnd.current = Date.now()
    setEnding('running')
    const reply = await exchange(unconfirmed(), true)
    if (reply === null) return
    if (reply === 'failed') {
      if (retryAtOnce.current) return end()
      return setEnding('failed')
    }
    if (reply.kind === 'result') return onResult(reply.result, unconfirmed())
    setEnding('no')
    if (reply.kind !== 'open' && reply.kind !== 'finished') setSending(reply.kind)
  }

  const sync = useEffectEvent(() => void send())
  const reconnect = useEffectEvent(() => {
    if (!request.current) return void send()
    retryAtOnce.current = true
    request.current.controller.abort()
  })
  const look = useEffectEvent(() => {
    if (endsAt.current === null) return
    const now = Date.now()
    setLeft(Math.max(0, endsAt.current - now))
    if (endsAt.current > now) return
    // From here on the server takes nothing any more.
    if (now > endsAt.current + GRACE_MS) setTooLate(Object.keys(unsaved.current).length)
    if (now - lastEnd.current >= RETRY_MS) void end()
  })

  const hasClock = msLeft !== null
  useEffect(() => {
    if (msLeft !== null) endsAt.current = Date.now() + msLeft
    // A page out of the browser's memory may know old answers and an old time.
    sync()
    const comeBack = () => document.visibilityState === 'visible' && sync()
    document.addEventListener('visibilitychange', comeBack)
    window.addEventListener('online', reconnect)
    return () => {
      document.removeEventListener('visibilitychange', comeBack)
      window.removeEventListener('online', reconnect)
    }
  }, [msLeft])

  useEffect(() => {
    if (!hasClock) return
    const timer = setInterval(look, TICK_MS)
    return () => clearInterval(timer)
  }, [hasClock])

  const mustRetry = sending !== 'saved' && sending !== 'saving'
  useEffect(() => {
    if (!mustRetry) return
    const timer = setInterval(sync, RETRY_MS)
    return () => clearInterval(timer)
  }, [mustRetry])

  return {
    answer(index: number, answer: null | string) {
      unsaved.current[index] = answer
      if (index in doubtful.current) doubtful.current[index] = answer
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
    /** Once nothing is taken any more: how many answers did not arrive. */
    tooLate,
  }
}
