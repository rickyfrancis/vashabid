'use client'

import { useTranslations } from 'next-intl'
import { createContext, use, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import type { Sending } from '../../item-tasks/use-attempt'
import { useIsReady } from './use-is-ready'

/** Whether the sheet has shown a step already: a step that begins after that takes the learner to its heading. */
export const SheetIsOpen = createContext<RefObject<boolean>>({ current: false })

/**
 * The heading of a step of a sheet: answering, the check, the score, a correction. A step that begins on the open sheet
 * begins here, or the learner is left where the last one had them, on a phone far below what is new (#256). At once, and
 * after the step is there: a glide begun before it would be cut short. Give each step's heading a `key` of its own where
 * two can follow in one component.
 */
export function StepHeading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const isOpen = use(SheetIsOpen)
  useLayoutEffect(() => {
    if (!isOpen.current) return
    // The top, where the video lies above the heading; further only where that leaves the heading out of view.
    document.documentElement.scrollTo?.({ behavior: 'instant', top: 0 })
    heading.current?.scrollIntoView?.({ behavior: 'instant', block: 'nearest' })
    heading.current?.focus({ preventScroll: true })
  }, [isOpen])
  return <h2 className="text-lg font-semibold" ref={heading} tabIndex={-1}>{children}</h2>
}

/**
 * What to do and how far one is, beside the sheet or, on a narrow screen, above it and along the foot of the page. Both
 * go into the screen's `as-app`, beside the video where there is one.
 */
export function SheetLayout({ children, dock, info }: { children: ReactNode; dock?: ReactNode; info: ReactNode }) {
  // Fieldsets, so that all they hold is disabled until the page can answer a tap. They group nothing to a screen reader.
  const disabled = !useIsReady()
  return (
    <>
      <div className="as-side">
        <fieldset className="as-info min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4 text-foreground" disabled={disabled} role="presentation">{info}</fieldset>
        {dock ? <fieldset className="as-dock min-w-0 space-y-2 text-foreground" disabled={disabled} role="presentation">{dock}</fieldset> : null}
      </div>
      <fieldset className="as-main min-w-0" disabled={disabled} role="presentation">
        {/* What comes and goes in the column does so in here, never in the fieldset itself: there Chromium can leave the
            paper, a container of queries, with nothing laid out in it (#260). */}
        <div className="as-column">{children}</div>
      </fieldset>
    </>
  )
}

const refusals = { gone: 'gone', 'signed-out': 'sessionEnded', 'switched-off': 'switchedOff' } as const

/** Whether what was done is kept, and why the server takes nothing where that is so. */
export function SaveState({ sending }: { sending: Sending }) {
  const t = useTranslations('ExamSheets.answering')
  if (sending in refusals) return null
  return (
    <span className={sending === 'failed' ? 'text-sm font-semibold text-error dark:text-accent-300' : 'text-sm text-muted'} role={sending === 'failed' ? 'alert' : undefined}>
      {t(sending === 'failed' ? 'notSaved' : sending === 'saving' ? 'saving' : 'saved')}
    </span>
  )
}

export function Refusal({ sending }: { sending: Sending }) {
  const t = useTranslations('ExamSheets.answering')
  if (!(sending in refusals)) return null
  return (
    <div className="space-y-1" role="alert">
      <p className="text-sm font-semibold text-error dark:text-accent-300">{t(refusals[sending as keyof typeof refusals])}</p>
      {sending === 'signed-out' ? <SignInInNewTab /> : null}
    </div>
  )
}
