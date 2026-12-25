'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useRef } from 'react'

import { Button } from '@/components/ui'
import { askBeforeLeaving } from '@/lib/leave-question'
import { leavePage } from './leave-page'
import { examPath } from '@/features/exams/paths'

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

/** A way out that was asked about: what Leave and Stay do for it. */
interface Question {
  leave: () => void
  stay: () => void
}

/** One user of the guard: its dialog can show the page's question. */
interface Holder {
  hide: () => void
  show: (question: Question) => void
}

/**
 * The page is guarded once, however many parts of it want to be: one entry in the history and one question, in the
 * dialog of the first that asks for the guard, for as long as any does.
 */
const holders: Holder[] = []
let page: null | { disarm: () => void; leaving: boolean; showAgain: () => void } = null

function guardPage(locale: string) {
  /** The question that is open, and whose dialog shows it. */
  let open: null | { in: Holder; question: Question } = null
  /** Whether the entry that catches Back, pushed here, is the one the history is on. */
  let armed = false
  const show = (question: Question) => {
    open = { in: holders[0], question }
    holders[0]?.show(question)
  }
  const ask = (leave: () => void, stayHere: () => void = () => {}) =>
    show({
      leave: () => {
        open = null
        leave()
      },
      stay: () => {
        open = null
        stayHere()
      },
    })
  const onClick = (event: MouseEvent) => {
    const link = leavingLink(event)
    if (!link) return
    event.preventDefault()
    event.stopPropagation()
    ask(() => leavePage(link.href))
  }
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (guard.leaving) return
    event.preventDefault()
    // Older browsers ask only when this is set.
    event.returnValue = ''
  }
  // Back within the site goes to an entry of this same address first, which asks.
  /** Where the entry that catches Back is, and whether the page has an entry before its own to go back to. */
  let guardAt = ''
  let hasEntryBefore = true
  const arm = () => {
    history.pushState({ ...(history.state as object | null), [GUARD]: true }, '', location.href)
    armed = true
    guardAt = location.href
    // The push dropped any entry ahead: the guard's is the last, and the page's own is just before it.
    hasEntryBefore = history.length > 2
  }
  /** Back once more; where the page's entry is the first of the tab, there is none, and it leaves for the exam overview. */
  const goBack = () => {
    if (hasEntryBefore) history.back()
    else leavePage(`/${locale}${examPath('dtz-b1')}`)
  }
  /** Leaves with `leave` from the page's own entry, so that Back afterwards leaves the page in one press. */
  const offTheGuard = (leave: () => void) => {
    if (!armed) return leave()
    armed = false
    window.addEventListener('popstate', () => leave(), { once: true })
    history.back()
  }
  const onPopState = (event: PopStateEvent) => {
    if (guard.leaving || isGuard(event.state)) return
    armed = false
    ask(goBack, arm)
  }
  arm()
  const stopAsking = askBeforeLeaving((leave) => ask(() => offTheGuard(leave)))
  document.addEventListener('click', onClick, true)
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('popstate', onPopState)

  const guard = {
    disarm() {
      stopAsking()
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('popstate', onPopState)
      // The recording stopped here: the entry that caught Back goes, so that Back works as before. Only while the history
      // is still on it, at its address (its state may have been replaced by the router): a navigation is never undone.
      if (armed && !guard.leaving && location.href === guardAt) history.back()
    },
    leaving: false,
    /** The dialog that showed the question has gone while others stay: one of theirs shows it. */
    showAgain() {
      if (open && !holders.includes(open.in)) show(open.question)
    },
  }
  return guard
}

/** Holds the guard until the returned function is called. */
function hold(holder: Holder, locale: string): () => void {
  holders.push(holder)
  page ??= guardPage(locale)
  page.leaving = false
  page.showAgain()
  return () => {
    holders.splice(holders.indexOf(holder), 1)
    holder.hide()
    // In the same pass one part may let go and another take over: only then is it known whether anybody is left.
    queueMicrotask(() => {
      if (holders.length > 0) return page?.showAgain()
      page?.disarm()
      page = null
    })
  }
}

/**
 * The asking itself, for a dialog of any look: it is opened and closed through `dialog`, the focus goes to `stay`, and
 * `onClose` has to hear every closing of it.
 */
export function useLeaveGuard(active: boolean) {
  const locale = useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const stay = useRef<HTMLButtonElement>(null)
  /** What Leave and Stay do for the way out that was asked about; null once the dialog has no question. */
  const choice = useRef<null | Question>(null)

  useEffect(() => {
    if (!active) return
    const asking = dialog.current
    return hold(
      {
        hide() {
          // No answer after this: closing the dialog stays nowhere.
          choice.current = null
          if (asking?.open) asking.close()
        },
        show(question) {
          choice.current = question
          asking?.showModal()
          stay.current?.focus()
        },
      },
      locale,
    )
  }, [active, locale])

  function leave() {
    if (page) page.leaving = true
    const chosen = choice.current
    choice.current = null
    dialog.current?.close()
    chosen?.leave()
  }

  /** Escape, or Stay: the page stays as it is. */
  function onClose() {
    const chosen = choice.current
    choice.current = null
    chosen?.stay()
  }
  return { dialog, leave, onClose, stay }
}

/**
 * While a recording of Hören plays (#166), leaving the page asks first, since the recording is used up all the same: a
 * link of the site, Back within the site and a change of language open this dialog (Escape stays), and the browser
 * asks its own question before the page goes. Nothing asks before or after a recording.
 */
export function LeaveGuard({ playing }: { playing: { number: number; total: number } | null }) {
  const t = useTranslations('ExamMock')
  const titleId = useId()
  const { dialog, leave, onClose, stay } = useLeaveGuard(playing !== null)

  return (
    <dialog
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/50 sm:p-6"
      onClose={onClose}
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
