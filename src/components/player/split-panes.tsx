'use client'

import { useTranslations } from 'next-intl'
import { useId, type ReactNode } from 'react'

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
  return (
    <div className="ds-pl-split" data-pane={pane}>
      <fieldset className="ds-pl-switch">
        <legend className="ds-sr-only">{t('show')}</legend>
        <div className="ds-seg">
          {sides.map(([side, label]) => (
            <label key={side}>
              <input checked={pane === side} name={name} onChange={() => onPane(side)} type="radio" value={side} />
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
