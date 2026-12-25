'use client'

import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'

import { Button } from '@/components/ui'
import { ConnectionContext } from './connection'
import { listenForInstall } from './install-prompt'
import { NO_ACCOUNT_MARKER } from './marker'
import { browserOutbox } from './outbox/browser-outbox'
import type { Outbox } from './outbox/outbox'
import { OutboxContext } from './outbox-context'

const FLUSH_EVERY_MS = 10_000
/** The worker of a build: the address changes with the build, so that a new one is installed. */
const workerAddress = (build: string) => `/sw.js?build=${build}`
const LOOK_AGAIN_MS = 4_000

const subscribeToConnection = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

/** Whether the browser says there is a connection. The server shows it as there. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeToConnection, () => navigator.onLine, () => true)
}

/**
 * The installable app around every page (#169): registers the service worker and tells it whose pages these are, shows
 * that the device is offline and that a new version is ready, and sends what waits in the outbox when the connection
 * is back. The worker is registered in the production build only: in development its files would be kept stale.
 */
export function AppRuntime({ account, children, home, outbox: given }: { account: string; children: ReactNode; home?: string; outbox?: Outbox }) {
  const t = useTranslations('InstallableApp')
  const pathname = usePathname()
  const browserOnline = useOnline()
  // What the worker found: the site did or did not answer, whatever the browser thinks.
  const [reachable, setReachable] = useState(true)
  const online = browserOnline && reachable
  const [waiting, setWaiting] = useState<null | ServiceWorker>(null)
  /** Whose outbox held something the server will never take: that learner has to know. */
  const [refusedFor, setRefusedFor] = useState<null | string>(null)
  const isRefused = refusedFor === account

  // The worker says nothing of a page until the page says whose it is.
  useEffect(listenForInstall, [])

  // A worker left from a production build on this address would serve its stale files to the development server.
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'development') return
    void navigator.serviceWorker.getRegistrations().then((all) => Promise.all(all.map((registration) => registration.unregister()))).catch(() => {})
  }, [])

  // An app stays open for days: when it is come back to, it asks whether the site has a newer build.
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV === 'development') return
    const mine = process.env.APP_BUILD_ID ?? 'dev'
    const look = () => {
      if (document.visibilityState === 'hidden') return
      void fetch('/build-id.txt', { cache: 'no-store' })
        .then(async (response) => {
          const build = response.ok ? (await response.text()).trim() : mine
          if (/^\w+$/.test(build) && build !== mine) await navigator.serviceWorker.register(workerAddress(build), { scope: '/' })
        })
        .catch(() => {})
    }
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV === 'development') return
    let cancelled = false
    void navigator.serviceWorker.register(workerAddress(process.env.APP_BUILD_ID ?? 'dev'), { scope: '/' }).then((registration) => {
      if (cancelled) return
      if (!registration) return
      if (registration.waiting) setWaiting(registration.waiting)
      registration.addEventListener('updatefound', () => {
        const next = registration.installing
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller) setWaiting(registration.waiting ?? next)
        })
      })
    }, () => {})
    return () => void (cancelled = true)
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const heard = (event: MessageEvent) => {
      if (event.data?.type === 'network') setReachable(Boolean(event.data.reachable))
    }
    const container = navigator.serviceWorker
    container.addEventListener('message', heard)
    const back = () => setReachable(true)
    window.addEventListener('online', back)
    return () => {
      container.removeEventListener('message', heard)
      window.removeEventListener('online', back)
    }
  }, [])

  // While the site can't be reached, it is asked for now and then: the banner goes when it answers.
  useEffect(() => {
    if (reachable) return
    const timer = setInterval(() => {
      void fetch('/manifest.webmanifest', { cache: 'no-store', method: 'HEAD' }).then((response) => response.ok && setReachable(true), () => {})
    }, LOOK_AGAIN_MS)
    return () => clearInterval(timer)
  }, [reachable])

  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV === 'development') return
    // The files the page has loaded so far are named too: those that came before the worker had control are not kept otherwise.
    const files = performance
      .getEntriesByType('resource')
      .map(({ name }) => new URL(name, window.location.href))
      .filter((url) => url.origin === window.location.origin && url.pathname.startsWith('/_next/static/'))
      .map((url) => url.pathname)
    void navigator.serviceWorker.ready.then((registration) =>
      registration.active?.postMessage({ account, files, home, type: 'account', url: `${pathname}${window.location.search}` }),
    ).catch(() => {})
  }, [account, home, pathname])

  useEffect(() => {
    if (account === NO_ACCOUNT_MARKER) return
    const outbox = given ?? browserOutbox()
    const unsubscribe = outbox.subscribe(() => void outbox.state(account).then(({ refused }) => refused > 0 && setRefusedFor(account), () => {}))
    outbox.resume(account)
    void outbox.forgetOld().catch(() => {})
    const flush = () => void outbox.flush(account).catch(() => {})
    const now = () => void outbox.flush(account, { now: true }).catch(() => {})
    flush()
    window.addEventListener('online', now)
    window.addEventListener('focus', flush)
    const timer = setInterval(flush, FLUSH_EVERY_MS)
    return () => {
      unsubscribe()
      window.removeEventListener('online', now)
      window.removeEventListener('focus', flush)
      clearInterval(timer)
    }
  }, [account, given])

  const context = useMemo(
    () => (account === NO_ACCOUNT_MARKER ? null : { account, get outbox() { return given ?? browserOutbox() } }),
    [account, given],
  )

  // A waiting version takes over at a quiet moment: when the app goes out of sight. No page is loaded again for it.
  useEffect(() => {
    if (!waiting) return
    const whenHidden = () => {
      if (document.visibilityState !== 'hidden') return
      waiting.postMessage({ type: 'skip-waiting' })
      setWaiting(null)
    }
    document.addEventListener('visibilitychange', whenHidden)
    return () => document.removeEventListener('visibilitychange', whenHidden)
  }, [waiting])

  const notices = (
    <>
      {online ? null : (
        <div className="border-b border-border-strong bg-surface px-4 py-2 text-sm text-foreground" role="status">
          {t('offline.banner')}
        </div>
      )}
      {isRefused ? (
        <div className="border-b border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-foreground" role="alert">
          {t('outbox.refused')}
        </div>
      ) : null}
      {waiting ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-border-strong bg-surface px-4 py-2 text-sm text-foreground">
          <span className="font-semibold" role="status">{t('update.ready')}</span>
          <span className="text-muted">{t('update.hint')}</span>
          <Button
            onClick={() => {
              waiting.postMessage({ type: 'skip-waiting' })
              setWaiting(null)
            }}
            size="sm"
            variant="secondary"
          >
            {t('update.apply')}
          </Button>
        </div>
      ) : null}
    </>
  )

  return (
    <ConnectionContext.Provider value={online}>
      <OutboxContext.Provider value={context}>
        {notices}
        {children}
      </OutboxContext.Provider>
    </ConnectionContext.Provider>
  )
}
