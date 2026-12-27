'use client'

import { useParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { siteDay } from '@/features/exam-area/days'
import { ON_SCREEN_WAIT_MS, onScreenAddress, type OnScreenRequest } from './on-screen-request'

/** What is on the screen at once is asked for in one request. */
const waiting: OnScreenRequest[] = []
let next: Promise<boolean> | undefined
/** The requests that are not answered yet. */
const unanswered = new Set<Promise<boolean>>()

/** Resolves with whether it was stored. */
function ask(address: string, asked: OnScreenRequest): Promise<boolean> {
  waiting.push(asked)
  if (next) return next
  const request = new Promise<boolean>((resolve) => {
    setTimeout(() => {
      next = undefined
      const body = JSON.stringify(Object.assign({}, ...waiting.splice(0)))
      // Offline or refused, the next opening catches up. A redirect (signed out meanwhile) is not followed.
      fetch(address, { body, headers: { 'Content-Type': 'application/json' }, keepalive: true, method: 'POST', redirect: 'manual' }).then(
        (response) => resolve(response.ok),
        () => resolve(false),
      )
    }, 0)
  })
  next = request
  unanswered.add(request)
  void request.then(() => unanswered.delete(request))
  return request
}

/**
 * Resolves once what the pages on the screen have asked for is answered, or after `ON_SCREEN_WAIT_MS`. A page rendered
 * anew before that could be worked out from what is not stored yet, and show something else than is then stored.
 */
export function onScreenAnswered(): Promise<void> {
  return new Promise((resolve) => {
    const limit = setTimeout(resolve, ON_SCREEN_WAIT_MS)
    void Promise.all(unanswered).then(() => {
      clearTimeout(limit)
      resolve()
    })
  })
}

/**
 * Stands on a page that may be fetched ahead, which writes nothing while it is rendered (#221), and asks the server to
 * store what the page showed once it is really on the learner's screen: visible, not merely fetched or held by the router.
 * Again when the app comes to the front and when the browser restores the page. Safe to repeat. The progress snapshot,
 * for which the whole learner state is read, is asked for once a day while the page stands.
 */
export function OnScreen({ plan, snapshot }: OnScreenRequest) {
  const { locale } = useParams<{ locale: string }>()
  const snapshotOf = useRef<null | string>(null)
  useEffect(() => {
    const send = () => {
      if (document.visibilityState !== 'visible') return
      const day = siteDay(new Date())
      const withSnapshot = snapshot === true && snapshotOf.current !== day
      if (withSnapshot) snapshotOf.current = day
      void ask(onScreenAddress(locale), { ...(plan && { plan }), ...(withSnapshot && { snapshot }) }).then((stored) => {
        if (!stored && withSnapshot) snapshotOf.current = null
      })
    }
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) send()
    }
    send()
    document.addEventListener('visibilitychange', send)
    window.addEventListener('pageshow', restored)
    return () => {
      document.removeEventListener('visibilitychange', send)
      window.removeEventListener('pageshow', restored)
    }
  }, [locale, plan, snapshot])
  return null
}
