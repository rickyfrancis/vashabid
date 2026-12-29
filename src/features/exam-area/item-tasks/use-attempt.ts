'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { GRACE_MS, notKept, type Changes, type GivenAnswers, type KeptAnswers } from './rules'
import type { AttemptReply } from './types'

/** What is known of the answers on the page; the last three are why the server refuses them. */
export type Sending = 'failed' | 'gone' | 'saved' | 'saving' | 'signed-out' | 'switched-off'
export type Ending = 'failed' | 'no' | 'running'

const TICK_MS = 250
const RETRY_MS = 3000

/**
 * An open attempt on this page (#139). The server says what the answers are. The page only keeps the changes made here
 * that the server has not confirmed, each with the time it was made at, and sends them until it has: it has exactly that
 * change then, or a newer one from elsewhere. So it doesn't matter which requests fail, hang or arrive late.
 *
 * The server holds the time too: it says how much is left when the page opens, with every answer and when somebody comes
 * back to the page. At the end the attempt is handed in, again and again until that has worked.
 *
 * One request is on its way at a time. `ask` has to give it up when its signal says so.
 *
 * An answer is a letter, or more than that, as on an answer sheet (#256): then `same` says whether two are one.
 */
export function useAttempt<Result, Value = null | string>({ ask, kept, msLeft, onResult, onTimed, same }: {
  /** Sends changes, with `end` to hand in. */
  ask: (changes: Changes<Value>, end: boolean, signal: AbortSignal) => Promise<AttemptReply<Result, Value>>
  kept: KeptAnswers<Value>
  msLeft: null | number
  /** `unconfirmed`: the changes made here that the server had not confirmed. They may be in the result or not. */
  onResult: (result: Result, unconfirmed: Changes<Value>) => void
  /** Another window has begun it under exam conditions. */
  onTimed: () => void
  same?: (one: Value, other: Value) => boolean
}) {
  const [answers, setAnswers] = useState(kept.answers)
  const [sending, setSending] = useState<Sending>('saved')
  const [ending, setEnding] = useState<Ending>('no')
  const [failures, setFailures] = useState(0)
  const [left, setLeft] = useState(msLeft)
  const [mayBeLate, setMayBeLate] = useState<null | number>(null)
  const unconfirmed = useRef<Changes<Value>>({})
  const answeredAt = useRef(kept.answeredAt)
  /** How far the server's clock is ahead of this device's. */
  const ahead = useRef(0)
  const request = useRef<{ controller: AbortController; isEnd: boolean } | null>(null)
  const endsAt = useRef<null | number>(null)
  const lastEnd = useRef(-Infinity)

  const waiting = () => Object.keys(unconfirmed.current).length
  const isOver = () => endsAt.current !== null && endsAt.current <= Date.now()

  /** Null when another request has taken the place of this one. */
  async function exchange(isEnd: boolean): Promise<'failed' | AttemptReply<Result, Value> | null> {
    request.current?.controller.abort()
    const mine = { controller: new AbortController(), isEnd }
    request.current = mine
    const reply = await ask(unconfirmed.current, isEnd, mine.controller.signal).catch(() => 'failed' as const)
    if (request.current !== mine) return null
    request.current = null
    return reply
  }

  /** It didn't work: after a pause the page asks again. */
  function pause(why: Sending) {
    setSending(why === 'failed' && waiting() === 0 ? 'saved' : why)
    setFailures((count) => count + 1)
  }

  /** `anew` gives up a request that is on its way. */
  async function send(anew = false): Promise<void> {
    if (isOver()) return
    // Also while another request is on its way: what was changed since is not saved yet. That request sends it when it ends.
    if (waiting() > 0) setSending((now) => (now === 'saved' ? 'saving' : now))
    if (request.current && !anew) return
    const sent = unconfirmed.current
    // Counted from before the request, so that this page never believes it has more time than the server gives.
    const asked = Date.now()
    const reply = await exchange(false)
    if (reply === null) return
    if (reply === 'failed') return pause('failed')
    // Too late, or handed in from another window.
    if (reply.kind === 'finished' || reply.kind === 'result') return end()
    if (reply.kind !== 'open') return pause(reply.kind)

    answeredAt.current = reply.answeredAt
    ahead.current = reply.now - asked
    endsAt.current = reply.msLeft === null ? null : asked + reply.msLeft
    const open = notKept(unconfirmed.current, reply, same)
    unconfirmed.current = open
    setAnswers({ ...reply.answers, ...answersOf(open) })
    if (reply.msLeft !== null && msLeft === null) onTimed()
    if (waiting() === 0) return setSending('saved')
    // What was changed meanwhile goes at once; what the server did not take waits.
    if (Object.entries(open).some(([item, change]) => sent[item] !== change)) return send()
    pause('failed')
  }

  async function end(anew = false): Promise<void> {
    if (request.current?.isEnd && !anew) return
    lastEnd.current = Date.now()
    setEnding('running')
    const reply = await exchange(true)
    if (reply === null) return
    if (reply !== 'failed' && reply.kind === 'result') return onResult(reply.result, unconfirmed.current)
    const why = reply === 'failed' || reply.kind === 'open' || reply.kind === 'finished' ? 'failed' : reply.kind
    setEnding(why === 'failed' ? 'failed' : 'no')
    pause(why)
  }

  const sync = useEffectEvent(() => void send())
  const reconnect = useEffectEvent(() => {
    lastEnd.current = -Infinity
    void (request.current?.isEnd ? end(true) : send(true))
  })
  const look = useEffectEvent(() => {
    if (endsAt.current === null) return
    const now = Date.now()
    setLeft(Math.max(0, endsAt.current - now))
    if (endsAt.current > now) return
    // From here on the server takes nothing any more.
    if (now > endsAt.current + GRACE_MS) setMayBeLate(waiting())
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

  useEffect(() => {
    if (failures === 0) return
    const timer = setTimeout(sync, RETRY_MS)
    return () => clearTimeout(timer)
  }, [failures])

  return {
    answer(index: number, answer: Value) {
      const at = Math.max(Date.now() + ahead.current, (answeredAt.current[index] ?? 0) + 1, (unconfirmed.current[index]?.at ?? 0) + 1)
      unconfirmed.current = { ...unconfirmed.current, [index]: { answer, at } }
      setAnswers((current) => ({ ...current, [index]: answer }))
      void send()
    },
    answers,
    end: () => void end(),
    ending,
    isTimeUp: left === 0,
    left,
    /** Once nothing is taken any more: how many answers the server has not confirmed. */
    mayBeLate,
    sending,
  }
}

const answersOf = <Value,>(changes: Changes<Value>): GivenAnswers<Value> => Object.fromEntries(Object.entries(changes).map(([item, { answer }]) => [item, answer]))
