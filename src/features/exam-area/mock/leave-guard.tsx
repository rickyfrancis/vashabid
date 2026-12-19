'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef } from 'react'

import { Button } from '@/components/ui'
import { leavePage } from './leave-page'

/** What the history holds for the entry that catches Back while a recording plays. */
const GUARD = 'vashabidRecordingGuard'
const isGuard = (state: unknown) => typeof state === 'object' && state !== null && GUARD in state

/** A link that takes the learner off this page: not one to a new tab, a download or a place on the page itself. */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return null
  const to = new URL(link.href, location.href)
  return to.pathname === location.pathname && to.search === location.search && to.hash ? null : link
}

/**
 * While a recording of Hören plays (#166), leaving the page asks first, since the recording is used up all the same: a
 * link of the site and Back within the site open this dialog (Escape stays), and the browser asks its own question before
 * the page goes. Nothing asks before or after a recording.
 */
export function LeaveGuard({ playing }: { playing: { number: number; total: number } | null }) {
  const t = useTranslations('ExamMock')
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const stay = useRef<HTMLButtonElement>(null)
  /** What Leave and Stay do for the way out that was asked about. */
  const choice = useRef<{ leave: () => void; stay: () => void } | null>(null)
  const leaving = useRef(false)
  const active = playing !== null

  useEffect(() => {
    if (!active) return
    const asking = dialog.current
    const ask = (leave: () => void, stayHere: () => void = () => {}) => {
      choice.current = { leave, stay: stayHere }
      dialog.current?.showModal()
      stay.current?.focus()
    }
    const onClick = (event: MouseEvent) => {
      const link = leavingLink(event)
      if (!link) return
      event.preventDefault()
      event.stopPropagation()
      ask(() => leavePage(link.href))
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return
      event.preventDefault()
      // Older browsers ask only when this is set.
      event.returnValue = ''
    }
    // Back within the site goes to an entry of this same address first, which asks.
    const arm = () => history.pushState({ ...(history.state as object | null), [GUARD]: true }, '', location.href)
    const onPopState = (event: PopStateEvent) => {
      if (leaving.current || isGuard(event.state)) return
      ask(() => history.back(), arm)
    }
    arm()
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('popstate', onPopState)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('popstate', onPopState)
      if (asking?.open) asking.close()
      // The recording ended here: the entry that caught Back goes, so that Back works as before.
      if (!leaving.current && isGuard(history.state)) history.back()
    }
  }, [active])

  function leave() {
    leaving.current = true
    const chosen = choice.current
    choice.current = null
    dialog.current?.close()
    chosen?.leave()
  }

  return (
    <dialog
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/50 sm:p-6"
      onClose={() => {
        // Escape, or Stay: the page stays as it is.
        const chosen = choice.current
        choice.current = null
        chosen?.stay()
      }}
      ref={dialog}
    >
      <h2 className="font-display text-xl font-semibold tracking-tight" id={titleId}>{t('leaveTitle')}</h2>
      {playing ? <p className="mt-2 leading-7 text-muted">{t('leaveText', playing)}</p> : null}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
        <Button onClick={() => dialog.current?.close()} ref={stay}>{t('stay')}</Button>
        <Button onClick={leave} variant="secondary">{t('leave')}</Button>
      </div>
    </dialog>
  )
}
