'use client'

import { usePathname, useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef } from 'react'

import { mayRefresh } from './may-refresh'

/** Where the tabs of this browser tell each other whose pages they show. Nothing is kept in the browser for it. */
const ACCOUNT_CHANNEL = 'vb-account'

const loadAnew = (href: string) => window.location.assign(href)

const writes = (input: RequestInfo | URL, init?: RequestInit) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method === 'GET' || method === 'HEAD') return false
  const address = input instanceof Request ? input.url : String(input)
  return new URL(address, window.location.href).origin === window.location.origin
}

/**
 * What keeps the pages Next.js holds in the client (#190) true. A page shown from there, and the page on screen when the
 * app comes back, is fetched again and replaced in place. Whatever is written to the server makes every page held stale,
 * also through a route that no server action revalidates. Once another tab has signed out or in as somebody else, the
 * screen here is left as it is (a letter being written says so itself), and the next step away is a page load: the frame
 * around the pages still names the earlier account.
 */
export function SeenPages({ account, load = loadAnew }: { account: string; load?: (href: string) => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const isOthers = useRef(false)

  useEffect(() => {
    let isWanted = false
    let isAsking = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = async () => {
      if (!isWanted || isAsking || isOthers.current || !mayRefresh(document)) return
      isAsking = true
      // A refresh that gets no answer would load the page anew, and lose what is on it.
      const answers = await fetch('/manifest.webmanifest', { cache: 'no-store', method: 'HEAD' }).then((response) => response.ok, () => false)
      isAsking = false
      if (!answers) isWanted = false
      if (!isWanted || isOthers.current || !mayRefresh(document)) return
      isWanted = false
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
      const response = await original.call(window, input, init)
      if (writes(input, init) && response.status < 400) router.forget()
      return response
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
      if (data !== account) router.forget()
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
