'use client'

import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { FocusEvent, ReactNode, Ref } from 'react'

import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'

/**
 * A control the keyboard reaches is never left under one of the two bars (#187). The browser does not scroll to what is
 * within the window, covered or not, and scroll margins differ in what they move: so it is asked here.
 */
function bringClear({ currentTarget, target }: FocusEvent<HTMLDivElement>) {
  if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return
  const bar = currentTarget.querySelector(':scope > .ds-pl-bar')
  const answers = currentTarget.querySelector(':scope > .ds-pl-answerbar')
  // A dialog lies above the bars.
  if (!bar || bar.contains(target) || answers?.contains(target) || target.closest('dialog')) return
  const box = target.getBoundingClientRect()
  // No answer bar, or an empty one that is not shown: the window's end.
  const end = answers?.getClientRects().length ? answers.getBoundingClientRect().top : window.innerHeight
  if (box.top < bar.getBoundingClientRect().bottom || box.bottom > end) target.scrollIntoView?.({ behavior: 'instant', block: 'center' })
}

/**
 * The player (#177): one task with nothing else around it. This folder holds its generic parts, which know no exercise:
 * the frame with its bar (way out, the part's name, clock, progress) and answer bar (`player-frame`), answer keys
 * (`answer-keys`), the save state (`save-state`), the head of a result (`result-header`), the dialog that asks before
 * leaving (`leave-dialog`) and the text beside the questions (`split-panes`). Their styles are `src/styles/player.css`.
 * While a player is on the page, the app's header, navigation and footer are hidden (the CSS does that, not the frame).
 */
export function PlayerFrame({ answerBar, area, children, leaveGuard, onLeave, progress, timer, title, titleLang = 'de', titleRef }: {
  /** The bar at the bottom: what one does with the answers. */
  answerBar?: ReactNode
  area: 'hoeren' | 'lesen' | 'lid' | 'neutral' | 'schreiben' | 'sprechen'
  children: ReactNode
  /** The dialog that asks before leaving, if the page has one. */
  leaveGuard?: ReactNode
  /** The way out: a page, or what to do. */
  onLeave?: (() => void) | string
  progress?: { done: number; label: string; total: number }
  /** The right side of the bar: the clock and what belongs to it. */
  timer?: ReactNode
  /** The part's name. German, as exam terms are, unless `titleLang` says otherwise. */
  title: string
  titleLang?: string
  /** For a page that leads the focus to its name. */
  titleRef?: Ref<HTMLHeadingElement>
}) {
  const t = useTranslations('Player')
  const close = <X aria-hidden="true" className="ds-icon" />
  return (
    <div className={cn('ds-root ds-pl', `ds-a-${area}`)} data-player="" onFocus={bringClear}>
      <header className="ds-pl-bar">
        {onLeave === undefined ? null : typeof onLeave === 'string' ? (
          <Link aria-label={t('leave')} className="ds-icon-btn" href={onLeave}>{close}</Link>
        ) : (
          <button aria-label={t('leave')} className="ds-icon-btn" onClick={onLeave} type="button">{close}</button>
        )}
        <h1 className="ds-pl-title" lang={titleLang} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1>
        {timer}
        {progress ? <PlayerProgress {...progress} /> : null}
      </header>
      <div className="ds-pl-main">{children}</div>
      {answerBar ? <div className="ds-pl-answerbar">{answerBar}</div> : null}
      {leaveGuard}
    </div>
  )
}

/** How far one is: the count and the line under the bar. */
export function PlayerProgress({ done, label, total }: { done: number; label: string; total: number }) {
  return (
    <>
      <span aria-hidden="true" className="ds-pl-count">{done}/{total}</span>
      <div aria-label={label} aria-valuemax={total} aria-valuemin={0} aria-valuenow={done} className="ds-pl-progress" role="progressbar">
        <span style={{ width: `${total ? (100 * done) / total : 0}%` }} />
      </div>
    </>
  )
}
