'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { usePathname, useRouter } from '@/features/i18n/navigation'
import { isAlwaysFresh } from './always-fresh'
import { fetchedAhead as fetched } from './fetched-ahead'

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

/** After this long without arriving, a tapped link stops saying it is busy: the step was called off. */
const BUSY_MS = 10_000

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
  const again = useRef<() => void>(undefined)
  useEffect(() => {
    shown.current = pathname
    // After a write the record is empty: the next step brings the tabs up to date.
    again.current?.()
  }, [pathname])

  useEffect(() => {
    let giveUp: (() => void) | undefined
    const fetchAhead = () => {
      giveUp?.()
      giveUp = whenIdle(() => {
        window.__NEXT_KEEP_SCREEN = true
        for (const href of list.split(' ')) {
          // Shadowing is loaded as a page of its own (`FrameLink`); the page on screen is here already.
          // Nor a page that is always fresh: its copy would never be shown, and rendering it may write (#216).
          if (!href || href === '/shadowing' || href === shown.current || isAlwaysFresh(href)) continue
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
    again.current = fetchAhead
    fetchAhead()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      again.current = undefined
      giveUp?.()
      document.removeEventListener('visibilitychange', onVisibility)
      window.__NEXT_KEEP_SCREEN = false
    }
  }, [list, router])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const unmark = () => {
      clearTimeout(timer)
      for (const link of document.querySelectorAll('a[data-busy]')) link.removeAttribute('data-busy')
    }
    // Next.js's link has prevented the browser's own step when this is heard: the app goes there.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      // Whatever is tapped now, the step tapped before is not the one under way.
      unmark()
      if (!event.defaultPrevented || !(link instanceof HTMLAnchorElement) || link.hasAttribute('data-busy-own')) return
      if (link.origin !== window.location.origin || (link.pathname === window.location.pathname && link.search === window.location.search)) return
      link.setAttribute('data-busy', '')
      timer = setTimeout(unmark, BUSY_MS)
    }
    document.addEventListener('click', onClick)
    window.addEventListener('popstate', unmark)
    window.addEventListener('offline', unmark)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', unmark)
      window.removeEventListener('offline', unmark)
    }
  }, [])

  useEffect(() => {
    for (const link of document.querySelectorAll('a[data-busy]')) link.removeAttribute('data-busy')
  }, [pathname, search])

  return null
}
