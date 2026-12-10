import type { ReactNode } from 'react'

/** A German word inside an English or Bangla message (`<de>…</de>`), marked for screen readers. */
export function german(chunks: ReactNode) {
  return <span lang="de">{chunks}</span>
}
