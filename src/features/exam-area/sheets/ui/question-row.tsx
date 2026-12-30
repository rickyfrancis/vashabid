'use client'

import type { KeyboardEvent } from 'react'

import type { BoxState } from '../pen'
import type { SheetQuestion } from '../table'
import { Box } from './box'
import { german } from './german'

export interface RowBox {
  disabled: boolean
  /** The right answer, as the check or the result shows it. */
  isKey?: boolean
  state: BoxState
}

const steps: Record<string, number> = { ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1 }

/**
 * A question as a group of radios. The arrow keys only move between the boxes: a mark can not be taken back freely, so
 * nothing is marked without a tap, Space or Enter.
 */
function move(event: KeyboardEvent<HTMLDivElement>) {
  const step = steps[event.key]
  if (!step) return
  event.preventDefault()
  const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  const at = radios.indexOf(event.target as HTMLButtonElement)
  radios[(at + step + radios.length) % radios.length]?.focus()
}

export function QuestionRow({ box, flag, onTap, question, tone }: {
  box: (letter: string) => RowBox
  /** While answering: the number on the right flags the question as unsure. */
  flag?: { on: boolean; toggle: () => void }
  onTap: (letter: string) => void
  question: SheetQuestion
  tone?: 'good' | 'wrong'
}) {
  const { kind, number } = question
  const boxes = question.letters.map((letter) => ({ letter, ...box(letter) }))
  // One tab stop a question: the cross, else the first box that can be used.
  const stop = (boxes.find(({ state }) => state === 'crossed') ?? boxes.find(({ disabled }) => !disabled) ?? boxes[0]).letter
  const label = `${german.question} ${number}${tone ? `, ${tone === 'wrong' ? german.wrong : german.right}` : ''}`

  return (
    <div className="as-row" data-kind={kind} data-tone={tone}>
      <span aria-hidden="true">{number}</span>
      <div aria-label={label} className="as-opts" onKeyDown={move} role="radiogroup">
        {boxes.map(({ disabled, isKey, letter, state }) => (
          <button
            aria-checked={state === 'crossed'}
            aria-disabled={disabled || undefined}
            aria-label={`${letter}${state === 'filled' ? `, ${german.filled}` : ''}${isKey ? `, ${german.rightAnswer}` : ''}`}
            className="as-opt"
            data-box={`${number}-${letter}`}
            data-key={isKey || undefined}
            key={letter}
            onClick={disabled ? undefined : () => onTap(letter)}
            role="radio"
            tabIndex={letter === stop ? 0 : -1}
            type="button"
          >
            <Box state={state} />
            <span aria-hidden="true">{letter}</span>
          </button>
        ))}
      </div>
      {flag ? (
        <button aria-label={`${german.question} ${number} ${german.unsure}`} aria-pressed={flag.on} className="as-flag" onClick={flag.toggle} type="button">
          {number}
        </button>
      ) : (
        <span aria-hidden="true">
          {number}
          {/* On paper only, where no colour says it (#261): a stroke through the number's place. */}
          {tone === 'wrong' ? <svg className="as-miss" data-sign="wrong" viewBox="0 0 12 12"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" /></svg> : null}
        </span>
      )}
    </div>
  )
}
