'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import type { Sending } from '../../item-tasks/use-attempt'

/**
 * What to do and how far one is, beside the sheet or, on a narrow screen, above it and along the foot of the page. Both
 * go into the screen's `as-app`, beside the video where there is one.
 */
export function SheetLayout({ children, dock, info }: { children: ReactNode; dock?: ReactNode; info: ReactNode }) {
  return (
    <>
      <div className="as-side">
        <div className="as-info space-y-3 rounded-xl border border-border bg-surface p-4 text-foreground">{info}</div>
        {dock ? <div className="as-dock space-y-2 text-foreground">{dock}</div> : null}
      </div>
      <div className="as-main">{children}</div>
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
