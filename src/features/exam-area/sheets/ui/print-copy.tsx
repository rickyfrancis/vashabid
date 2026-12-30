'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'

/**
 * Only paper: not on the screen, and in print the one thing of the page (`answer-sheet.css`). The size of the paper
 * stands here, not in the style sheet: a `@page` rule holds for everything that is printed, so it is there only where
 * there is a sheet to print. (Chromium takes no size from a named page.)
 */
export const PrintCopy = ({ children }: { children: ReactNode }) =>
  createPortal(
    <div className="as-print-only">
      <style>{'@page { size: A4 portrait; margin: 9mm; }'}</style>
      {children}
    </div>,
    document.body,
  )

/**
 * Whether the page has been printed, or is about to be: from then on a print copy is kept beside what is shown. It is
 * there before the browser takes its picture of the page, and it stays: a phone may say "done" before it has looked.
 */
export function useHasPrinted(): boolean {
  const [hasPrinted, setHasPrinted] = useState(false)
  useEffect(() => {
    const before = () => flushSync(() => setHasPrinted(true))
    window.addEventListener('beforeprint', before)
    return () => window.removeEventListener('beforeprint', before)
  }, [])
  return hasPrinted
}
