'use client'

import { useParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { utcDay } from '@/features/progress/review-days'
import { ON_SCREEN_WAIT_MS, onScreenAddress, type OnScreenRequest } from './on-screen-request'

interface Answer {
  /** The plan that was sent is not the one that is stored: the page shows something else. */
  planDiffers: boolean
  stored: boolean
}

/** What is on the screen at once is asked for in one request. */
const waiting: OnScreenRequest[] = []
let next: Promise<Answer> | undefined
/** The requests that are not answered yet. */
const unanswered = new Set<Promise<Answer>>()

function ask(address: string, asked: OnScreenRequest): Promise<Answer> {
  waiting.push(asked)
  if (next) return next
  const request = new Promise<Answer>((resolve) => {
    setTimeout(() => {
      next = undefined
      const body = JSON.stringify(Object.assign({}, ...waiting.splice(0)))
      // Offline or refused, the next opening catches up. A redirect (signed out meanwhile) is not followed.
      fetch(address, { body, headers: { 'Content-Type': 'application/json' }, keepalive: true, method: 'POST', redirect: 'manual' }).then(
        async (response) => {
          // 204 says that all is stored as it was sent.
          const said = response.status === 204 ? null : ((await response.json().catch(() => null)) as null | Partial<Answer>)
          resolve({ planDiffers: said?.planDiffers === true, stored: response.ok })
        },
        () => resolve({ planDiffers: false, stored: false }),
      )
    }, 0)
  })
  next = request
  unanswered.add(request)
  void request.then(() => unanswered.delete(request))
  return request
}

/**
 * Resolves once nothing that pages on the screen have asked for is open, also what was asked while waiting, or after
 * `ON_SCREEN_WAIT_MS`. A page rendered anew before that could be worked out from what is not stored yet, and show
 * something else than is then stored.
 */
export function onScreenAnswered(): Promise<void> {
  return new Promise((resolve) => {
    let isOver = false
    const over = () => {
      isOver = true
      clearTimeout(limit)
      resolve()
    }
    const limit = setTimeout(over, ON_SCREEN_WAIT_MS)
    void (async () => {
      while (!isOver && unanswered.size > 0) await Promise.all(unanswered)
      over()
    })()
  })
}

/**
 * Stands on a page that may be fetched ahead, which writes nothing while it is rendered (#221), and asks the server to
 * store what the page showed once it is really on the learner's screen: visible, not merely fetched or held by the router.
 * Again when the app comes to the front and when the browser restores the page. Safe to repeat. The progress snapshot,
 * for which the whole learner state is read, is asked for once while the page stands, by the day it is kept by. A page
 * whose plan is not the one stored asks `SeenPages` to render it anew, as if it came from the router's cache.
 */
export function OnScreen({ plan, snapshot }: OnScreenRequest) {
  const { locale } = useParams<{ locale: string }>()
  const snapshotOf = useRef<null | string>(null)
  /** Kept over a render anew, so that one is never followed by another. */
  const hasAskedAnew = useRef(false)
  useEffect(() => {
    // A page gone, or showing another plan by now, has nothing to ask for any more.
    let isGone = false
    if (!plan) hasAskedAnew.current = false
    const send = () => {
      if (document.visibilityState !== 'visible') return
      const day = utcDay(new Date())
      const withSnapshot = snapshot === true && snapshotOf.current !== day
      if (withSnapshot) snapshotOf.current = day
      void ask(onScreenAddress(locale), { ...(plan && { plan }), ...(withSnapshot && { snapshot }) }).then(({ planDiffers, stored }) => {
        if (!stored && withSnapshot) snapshotOf.current = null
        if (!plan) return
        if (!planDiffers) {
          if (stored) hasAskedAnew.current = false
          return
        }
        if (isGone || hasAskedAnew.current) return
        hasAskedAnew.current = true
        window.dispatchEvent(new Event('next:shown-from-cache'))
      })
    }
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) send()
    }
    send()
    document.addEventListener('visibilitychange', send)
    window.addEventListener('pageshow', restored)
    return () => {
      isGone = true
      document.removeEventListener('visibilitychange', send)
      window.removeEventListener('pageshow', restored)
    }
  }, [locale, plan, snapshot])
  return null
}
