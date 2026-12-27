'use client'

import { useParams } from 'next/navigation'
import { useEffect } from 'react'

import { onScreenAddress, type OnScreenRequest } from './on-screen-request'

/** What is on the screen at once is asked for in one request. */
const waiting: OnScreenRequest[] = []
let timer: ReturnType<typeof setTimeout> | undefined

function ask(address: string, asked: OnScreenRequest) {
  waiting.push(asked)
  timer ??= setTimeout(() => {
    timer = undefined
    const body = JSON.stringify(Object.assign({}, ...waiting.splice(0)))
    // Offline or refused, the next opening catches up. A redirect (signed out meanwhile) is not followed.
    void fetch(address, { body, headers: { 'Content-Type': 'application/json' }, keepalive: true, method: 'POST', redirect: 'manual' }).catch(() => {})
  }, 0)
}

/**
 * Stands on a page that may be fetched ahead, which writes nothing while it is rendered (#221), and asks the server to
 * store what the page showed once it is really on the learner's screen: visible, not merely fetched or held by the router.
 * Again when the app comes to the front and when the browser restores the page. Safe to repeat.
 */
export function OnScreen({ plan, snapshot }: OnScreenRequest) {
  const { locale } = useParams<{ locale: string }>()
  useEffect(() => {
    const send = () => {
      if (document.visibilityState === 'visible') ask(onScreenAddress(locale), { ...(plan && { plan }), ...(snapshot && { snapshot }) })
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
