import type { ReactNode } from 'react'

/**
 * STAND-IN for lane u4's `SignedOutFrame({ children })` (same signature); the coordinator keeps u4's at merge.
 * The account flows render through it: a centred card on wide screens, full width on phones.
 */
export function SignedOutFrame({ children }: { children: ReactNode }) {
  return <div className="flow-frame">{children}</div>
}
