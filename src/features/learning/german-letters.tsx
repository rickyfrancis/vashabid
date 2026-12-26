'use client'

import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'

import { MAX_ANSWER_LENGTH } from '@/features/grammar/exercises/grading'
import { cn } from '@/lib/cn'

/** The letters an English or Bangla keyboard lacks. */
const germanLetters = ['ä', 'ö', 'ü', 'ß'] as const

/**
 * ä, ö, ü and ß for one field: each writes at the field's cursor and leaves
 * the focus there. One tab stop (a toolbar): the arrow keys move along it.
 */
export function GermanLetters({
  buttonClassName = 'size-10',
  field,
  label,
}: {
  buttonClassName?: string
  field: RefObject<HTMLInputElement | null>
  label: string
}) {
  const [current, setCurrent] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const write = (letter: string) => {
    const input = field.current
    if (!input) return
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    if (input.value.length - (end - start) < MAX_ANSWER_LENGTH) input.setRangeText(letter, start, end, 'end')
    input.focus()
  }

  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = (current + step + germanLetters.length) % germanLetters.length
    setCurrent(next)
    buttons.current[next]?.focus()
  }

  return (
    <div aria-label={label} className="mt-2 flex gap-2" onKeyDown={move} role="toolbar">
      {germanLetters.map((letter, index) => (
        <button
          className={cn(
            'rounded-lg border border-border-strong bg-surface text-lg font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
            buttonClassName,
          )}
          key={letter}
          lang="de"
          onClick={() => {
            setCurrent(index)
            write(letter)
          }}
          // The press must not take the focus, or a phone's keyboard closes.
          onMouseDown={(event) => event.preventDefault()}
          ref={(element) => {
            buttons.current[index] = element
          }}
          tabIndex={index === current ? 0 : -1}
          type="button"
        >
          {letter}
        </button>
      ))}
    </div>
  )
}
