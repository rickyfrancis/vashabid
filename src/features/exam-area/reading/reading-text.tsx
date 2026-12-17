'use client'

import { Fragment, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import type { TextPiece } from './text-pieces'
import type { ReadingText as Text } from './types'

/** The mark of the first passage that proves an item, to lead there. */
export const passageOf = (item: number) => document.querySelector<HTMLElement>(`mark[data-proves~="${item}"]`)

/** Pieces next to each other that prove the same items are one passage. */
function inPassages(pieces: TextPiece[]): { pieces: TextPiece[]; proves: string }[] {
  const groups: { pieces: TextPiece[]; proves: string }[] = []
  for (const piece of pieces) {
    const proves = piece.proves?.join(' ') ?? ''
    const last = groups.at(-1)
    if (last?.proves === proves) last.pieces.push(piece)
    else groups.push({ pieces: [piece], proves })
  }
  return groups
}

/** An empty line is a small space here, or a letter with gaps, whose lines are high, would fall apart. */
const inParagraphs = (text: string) =>
  text.split(/\n{2,}/).map((paragraph, index) => (
    <Fragment key={index}>
      {index > 0 ? <span className="block h-3" /> : null}
      {paragraph}
    </Fragment>
  ))

/**
 * The German texts of a reading task. With `onWord`, the words Vashabid has can be tapped; all of them are one tab stop
 * and the arrow keys go from word to word, as in the site's sentences. Ads have their letters.
 */
export function ReadingTexts({ gap, lettered, onWord, texts }: {
  gap?: (number: number) => ReactNode
  lettered: boolean
  onWord?: (slug: string, word: HTMLElement) => void
  texts: Text[]
}) {
  const root = useRef<HTMLDivElement>(null)
  const [tabStop, setTabStop] = useState(0)
  let wordIndex = 0

  function onKeyDown(event: KeyboardEvent<HTMLElement>, index: number, slug: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      return onWord?.(slug, event.currentTarget)
    }
    const words = root.current?.querySelectorAll<HTMLElement>('[data-word]') ?? []
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, End: words.length - 1, Home: 0 }[event.key]
    if (target === undefined) return
    event.preventDefault()
    const next = Math.min(Math.max(target, 0), words.length - 1)
    setTabStop(next)
    words[next]?.focus()
  }

  const show = ({ gap: number, text, word }: TextPiece, key: number) => {
    if (number !== undefined) return <Fragment key={key}>{gap?.(number)}</Fragment>
    if (!word || !onWord) return <Fragment key={key}>{inParagraphs(text)}</Fragment>
    const index = wordIndex++
    // A span, as a button could not be broken like the text around it: a comma would begin the next line.
    return (
      <span
        className="cursor-pointer rounded-sm decoration-border-strong decoration-dotted underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        data-word=""
        key={key}
        onClick={(event) => {
          setTabStop(index)
          onWord(word.slug, event.currentTarget)
        }}
        onKeyDown={(event) => onKeyDown(event, index, word.slug)}
        role="button"
        tabIndex={index === tabStop ? 0 : -1}
      >
        {text}
      </span>
    )
  }

  return (
    <div className="divide-y divide-border" lang="de" ref={root}>
      {texts.map(({ heading, pieces }, index) => (
        <div className="py-3 first:pt-0 last:pb-0" key={index}>
          {heading || lettered ? (
            <h2 className="mb-1 font-semibold leading-7 text-foreground">
              {lettered ? <span className="mr-2 inline-grid size-7 place-items-center rounded-md bg-brand-700 text-white dark:bg-brand-300 dark:text-brand-950">{String.fromCharCode(97 + index)}</span> : null}
              {heading}
            </h2>
          ) : null}
          <div className={`whitespace-pre-line break-words text-foreground ${gap ? 'leading-[3rem]' : 'leading-8'}`}>
            {inPassages(pieces).map(({ pieces: group, proves }, position) =>
              proves ? (
                <mark className="rounded-sm bg-accent-200 text-neutral-950 focus:outline-2 focus:outline-focus" data-proves={proves} key={position} tabIndex={-1}>
                  {group.map(show)}
                </mark>
              ) : (
                <Fragment key={position}>{group.map(show)}</Fragment>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
