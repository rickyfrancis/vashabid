'use client'

import { Fragment, useRef, useState } from 'react'

import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { MarkLabel, markStyles } from './comprehension'
import type { SentenceSegment } from './sentence-links-view-model'

/**
 * A German sentence whose words link to their word pages (#24). The
 * sentence is one tab stop (a roving tab index): the arrow keys, Home and
 * End move between its words, so a page of examples is not a hundred tab
 * stops; screen readers still list every link. `describedBy` names the hint
 * that says so. The page's own word is marked, not linked. With
 * comprehensible input on, the new word is highlighted and unknown words
 * are underlined, each mark also said in words for screen readers.
 */
export function LinkedSentence({
  className,
  describedBy,
  gapLabel,
  id,
  revealGaps = false,
  segments,
}: {
  className?: string
  describedBy?: string
  /** A gap's name for screen readers (a shared-sentence card's tested word, #88). */
  gapLabel?: string
  /** The sentence's id, for a control it describes (a reading sentence's read toggle). */
  id?: string
  /** Shows a gapped word, marked like the page's own word (a review card's answer). */
  revealGaps?: boolean
  segments: SentenceSegment[]
}) {
  const links = useRef<(HTMLAnchorElement | null)[]>([])
  // The tab stop belongs to the sentence it was moved in: another sentence
  // (a review card moving on) starts again on its first word.
  const sentence = segments.map((segment) => `${segment.slug ?? ''}:${segment.text}`).join('|')
  const [tabStop, setTabStop] = useState({ index: 0, sentence })
  const active = tabStop.sentence === sentence ? tabStop.index : 0
  const setActive = (index: number) => setTabStop({ index, sentence })
  let linkIndex = 0

  const moveTo = (index: number) => {
    const count = links.current.filter(Boolean).length
    const next = Math.min(Math.max(index, 0), count - 1)
    setActive(next)
    links.current[next]?.focus()
  }

  const onKeyDown = (index: number) => (event: React.KeyboardEvent<HTMLAnchorElement>) => {
    const targets: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      End: Number.MAX_SAFE_INTEGER,
      Home: 0,
    }
    if (!(event.key in targets)) return
    event.preventDefault()
    moveTo(targets[event.key])
  }

  return (
    <p className={className} id={id} lang="de">
      {segments.map((segment, position) => {
        const mark = segment.mark
        if (segment.gap && !revealGaps) {
          return (
            <span className="text-accent-700 dark:text-accent-300" data-gap="" key={position}>
              ___
              {gapLabel ? <span className="sr-only">{` (${gapLabel})`}</span> : null}
            </span>
          )
        }
        if (segment.current || segment.gap) {
          return (
            <strong
              className={cn('font-[inherit] text-accent-700 dark:text-accent-300', mark && markStyles[mark])}
              data-mark={mark}
              key={position}
            >
              {segment.text}
              {mark ? <MarkLabel mark={mark} /> : null}
            </strong>
          )
        }
        if (!segment.slug) {
          if (!mark) return <Fragment key={position}>{segment.text}</Fragment>
          return (
            <span className={markStyles[mark]} data-mark={mark} key={position}>
              {segment.text}
              <MarkLabel mark={mark} />
            </span>
          )
        }
        const index = linkIndex++
        return (
          <Link
            aria-describedby={describedBy}
            className={cn(
              mark
                ? cn('rounded-sm decoration-2 hover:decoration-accent-500', markStyles[mark])
                : 'rounded-sm decoration-border decoration-2 underline-offset-[0.2em] hover:underline hover:decoration-accent-500',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
            )}
            data-mark={mark}
            href={`/words/${segment.slug}`}
            key={position}
            onFocus={() => setActive(index)}
            onKeyDown={onKeyDown(index)}
            ref={(element: HTMLAnchorElement | null) => {
              links.current[index] = element
            }}
            tabIndex={index === active ? 0 : -1}
            title={segment.headword}
          >
            {segment.text}
            {mark ? <MarkLabel mark={mark} /> : null}
          </Link>
        )
      })}
    </p>
  )
}
