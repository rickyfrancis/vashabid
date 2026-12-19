'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

export type Pane = 'questions' | 'source'

/**
 * A text and its questions: side by side on wide screens; on narrow ones one of them, with a switch between the two.
 * The owner holds which one, so that it can lead to the text.
 */
export function SplitPanes({ children, count, onPane, pane, source, sourceName }: {
  children: ReactNode
  /** How far one is, beside "Questions" on the switch. */
  count?: string
  onPane: (pane: Pane) => void
  pane: Pane
  source: ReactNode
  sourceName: string
}) {
  const t = useTranslations('Player')
  const name = useId()
  const sides = [['source', sourceName], ['questions', t('questions')]] as const
  const split = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLFieldSetElement>(null)
  // Where each side was read to, so that the switch turns back to the same place (#177).
  const read = useRef<Partial<Record<Pane, number>>>({})
  const shown = useRef(pane)
  useLayoutEffect(() => {
    shown.current = pane
  }, [pane])
  const stuckAt = () => (bar.current ? parseFloat(getComputedStyle(bar.current).top) || 0 : 0)
  useEffect(() => {
    const note = () => {
      const box = split.current?.getBoundingClientRect()
      // Only while the two sides are what is on the screen.
      if (box && box.top <= stuckAt() && box.bottom > stuckAt()) read.current[shown.current] = window.scrollY
    }
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])

  function turnTo(side: Pane) {
    const box = split.current?.getBoundingClientRect()
    const start = box ? window.scrollY + box.top - stuckAt() : window.scrollY
    const to = read.current[side] ?? Math.min(window.scrollY, start)
    flushSync(() => onPane(side))
    shown.current = side
    window.scrollTo(0, to)
  }
  return (
    <div className="ds-pl-split" data-pane={pane} ref={split}>
      <fieldset className="ds-pl-switch" ref={bar}>
        <legend className="ds-sr-only">{t('show')}</legend>
        <div className="ds-seg">
          {sides.map(([side, label]) => (
            <label key={side}>
              <input checked={pane === side} name={name} onChange={() => turnTo(side)} type="radio" value={side} />
              <span>
                <span>
                  {label}
                  {side === 'questions' && count ? <> <span className="ds-num">{count}</span></> : null}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {/* It scrolls, and its text may hold nothing to focus: the keyboard reaches it here. */}
      <div aria-label={sourceName} className="ds-pl-pane ds-pl-source" role="group" tabIndex={0}>{source}</div>
      <div className="ds-pl-pane ds-pl-questions">{children}</div>
    </div>
  )
}
