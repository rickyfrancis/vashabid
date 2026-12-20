'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { usePathname, useRouter } from '@/features/i18n/navigation'

/** As long as Next.js keeps what was fetched ahead (`staleTimes`): fetching a page again within it is a waste. */
const WINDOW_MS = 5 * 60_000
/** After the page has loaded, before the app counts as idle. */
const QUIET_MS = 1_000

declare global {
  interface Window {
    /** Read by the patched Next.js: a page not there yet keeps the current screen instead of showing its skeleton. */
    __NEXT_KEEP_SCREEN?: boolean
  }
}

/** When each tab was last fetched ahead. Opening Today builds the day's plan, so this is for the whole tab's life. */
const fetched = new Map<string, number>()

/** Calls `work` once the page has loaded and the browser has nothing better to do; returns what gives it up. */
function whenIdle(work: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  const wait = () => {
    timer = setTimeout(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(work, { timeout: QUIET_MS })
      else work()
    }, QUIET_MS)
  }
  if (document.readyState === 'complete') wait()
  else window.addEventListener('load', wait, { once: true })
  return () => {
    window.removeEventListener('load', wait)
    clearTimeout(timer)
    if (idle !== undefined) window.cancelIdleCallback(idle)
  }
}

/**
 * How moving about the app frame feels native (#190): the tabs are fetched in full ahead of the first tap, a page that
 * has to be waited for leaves the current screen where it is, and the tapped link says that it is busy. The frame's own
 * links say so themselves (`FrameLink`).
 */
export function FrameNavigation({ tabs }: { tabs: string[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()?.toString()
  const list = tabs.join(' ')
  const shown = useRef(pathname)
  useEffect(() => {
    shown.current = pathname
  }, [pathname])

  useEffect(() => {
    let giveUp: (() => void) | undefined
    const fetchAhead = () => {
      giveUp?.()
      giveUp = whenIdle(() => {
        window.__NEXT_KEEP_SCREEN = true
        for (const href of list.split(' ')) {
          // Shadowing is loaded as a page of its own (`FrameLink`); the page on screen is here already.
          if (!href || href === '/shadowing' || href === shown.current) continue
          const key = `${document.documentElement.lang} ${href}`
          if (Date.now() - (fetched.get(key) ?? -WINDOW_MS) < WINDOW_MS) continue
          fetched.set(key, Date.now())
          router.prefetch(href, { kind: 'full' } as Parameters<typeof router.prefetch>[1])
        }
      })
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchAhead()
    }
    fetchAhead()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      giveUp?.()
      document.removeEventListener('visibilitychange', onVisibility)
      window.__NEXT_KEEP_SCREEN = false
    }
  }, [list, router])

  useEffect(() => {
    // Next.js's link has prevented the browser's own step when this is heard: the app goes there.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!event.defaultPrevented || !(link instanceof HTMLAnchorElement) || link.hasAttribute('data-busy-own')) return
      if (link.origin !== window.location.origin || (link.pathname === window.location.pathname && link.search === window.location.search)) return
      link.setAttribute('data-busy', '')
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  useEffect(() => {
    for (const link of document.querySelectorAll('a[data-busy]')) link.removeAttribute('data-busy')
  }, [pathname, search])

  return null
}
