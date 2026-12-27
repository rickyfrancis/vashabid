'use client'

import { usePathname, useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef } from 'react'

import { isAlwaysFresh } from './always-fresh'
import { fetchedAhead } from './fetched-ahead'
import { mayRefresh } from './may-refresh'
import { onScreenAnswered } from './on-screen'
import { isOnScreenAddress } from './on-screen-request'

/** Where the tabs of this browser tell each other whose pages they show. Nothing is kept in the browser for it. */
const ACCOUNT_CHANNEL = 'vb-account'

const loadAnew = (href: string) => window.location.assign(href)

const writes = (input: RequestInfo | URL, init?: RequestInit) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method === 'GET' || method === 'HEAD') return false
  const address = new URL(input instanceof Request ? input.url : String(input), window.location.href)
  // What a page on screen has stored is what the pages show already (#221).
  return address.origin === window.location.origin && !isOnScreenAddress(address.pathname)
}

/**
 * What keeps the pages Next.js holds in the client (#190) true. A page shown from there, and the page on screen when the
 * app comes back, is fetched again and replaced in place; never an exercise, a clock or a hand-in, nor once a newer
 * build answers. Whatever is written to the server makes every page held stale, also when the reply is an error or lost,
 * and through a route that no server action revalidates. Once another tab has signed out or in as somebody else, the
 * screen here is left as it is (a letter being written says so itself), and the next step away is a page load: the frame
 * around the pages still names the earlier account.
 */
export function SeenPages({ account, load = loadAnew }: { account: string; load?: (href: string) => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const isOthers = useRef(false)
  const onScreen = useRef(pathname)
  useEffect(() => {
    onScreen.current = pathname
  }, [pathname])

  const whose = useRef(account)
  useEffect(() => {
    if (whose.current !== account) fetchedAhead.clear()
    whose.current = account
  }, [account])

  useEffect(() => {
    let isWanted = false
    let isAsking = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = async () => {
      if (!isWanted || isAsking || isOthers.current || !mayRefresh(document)) return
      isAsking = true
      // A refresh that gets no answer, or one from a newer build, would load the page anew and lose what is on it. A
      // newer build is told of by the update notice (`AppRuntime`).
      const mine = process.env.APP_BUILD_ID ?? 'dev'
      const isSame = await fetch('/build-id.txt', { cache: 'no-store' })
        .then(async (response) => response.ok && (await response.text()).trim() === mine)
        .catch(() => false)
      // A page that shows what is not stored yet has it stored first (#221): rendered before, it could show something else.
      if (isSame) await onScreenAnswered()
      isAsking = false
      if (!isSame) isWanted = false
      if (!isWanted || isOthers.current || !mayRefresh(document)) return
      isWanted = false
      if (isAlwaysFresh(onScreen.current)) return
      startTransition(() => router.refresh({ keepCache: true }))
    }
    // After the event that asked: by then the focus has moved, or the dialog is gone.
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void attempt(), 0)
    }
    const want = () => {
      isWanted = true
      later()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') want()
    }
    const closed = new MutationObserver(() => {
      if (isWanted) later()
    })
    closed.observe(document.body, { attributeFilter: ['open', 'hidden'], attributes: true, childList: true, subtree: true })
    window.addEventListener('next:shown-from-cache', want)
    window.addEventListener('online', later)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('focusout', later)
    return () => {
      clearTimeout(timer)
      closed.disconnect()
      window.removeEventListener('next:shown-from-cache', want)
      window.removeEventListener('online', later)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('focusout', later)
    }
  }, [router])

  useEffect(() => {
    const original = window.fetch
    const watched: typeof window.fetch = async (input, init) => {
      const isWrite = writes(input, init)
      try {
        return await original.call(window, input, init)
      } finally {
        // Also on an error or a lost reply: the server may have written all the same.
        if (isWrite) {
          router.forget()
          fetchedAhead.clear()
        }
      }
    }
    window.fetch = watched
    return () => {
      if (window.fetch === watched) window.fetch = original
    }
  }, [router])

  useEffect(() => {
    const channel = new BroadcastChannel(ACCOUNT_CHANNEL)
    channel.onmessage = ({ data }) => {
      // A visitor's tab has nothing of anybody to hide.
      isOthers.current = data !== account && account !== 'none'
      if (data !== account) {
        router.forget()
        fetchedAhead.clear()
      }
    }
    channel.postMessage(account)
    // Before Next.js's link hears of it, which then leaves the step to us.
    const onClick = (event: MouseEvent) => {
      if (!isOthers.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin || link.target || link.hasAttribute('download')) return
      if (link.pathname === window.location.pathname && link.search === window.location.search && link.hash) return
      event.preventDefault()
      load(link.href)
    }
    document.addEventListener('click', onClick, true)
    return () => {
      channel.close()
      document.removeEventListener('click', onClick, true)
    }
  }, [account, load, router])

  // A step made without a link, such as Back: the same, once it is made.
  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (isOthers.current) load(window.location.href)
  }, [load, pathname])

  return null
}
