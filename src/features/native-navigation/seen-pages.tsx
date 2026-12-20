'use client'

import { useRouter } from 'next/navigation'
import { startTransition, useEffect } from 'react'

import { mayRefresh } from './may-refresh'

/** Where the tabs of this browser tell each other whose pages they show. */
const ACCOUNT_KEY = 'vb-account'

const writes = (input: RequestInfo | URL, init?: RequestInit) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method === 'GET' || method === 'HEAD') return false
  const address = input instanceof Request ? input.url : String(input)
  return new URL(address, window.location.href).origin === window.location.origin
}

/**
 * What keeps the pages Next.js holds in the client (#190) true. A page shown from there, and the page on screen when the
 * app comes back, is fetched again and replaced in place. Whatever is written to the server makes every page held stale,
 * also through a route that no server action revalidates. Another account in another tab takes them all.
 */
export function SeenPages({ account, reload = () => window.location.reload() }: { account: string; reload?: () => void }) {
  const router = useRouter()

  useEffect(() => {
    let isWanted = false
    let isAsking = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = async () => {
      if (!isWanted || isAsking || !mayRefresh(document)) return
      isAsking = true
      // A refresh that gets no answer would load the page anew, and lose what is on it.
      const answers = await fetch('/manifest.webmanifest', { cache: 'no-store', method: 'HEAD' }).then((response) => response.ok, () => false)
      isAsking = false
      if (!answers) isWanted = false
      if (!isWanted || !mayRefresh(document)) return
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
    try {
      window.localStorage.setItem(ACCOUNT_KEY, account)
    } catch {}
    const onStorage = ({ key, newValue }: StorageEvent) => {
      if (key !== ACCOUNT_KEY || newValue === null || newValue === account) return
      router.forget()
      // The frame around the pages names the account too: with another one signed in, this tab is loaded anew.
      if (newValue !== 'none' && account !== 'none') reload()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [account, reload, router])

  return null
}
