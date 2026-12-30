'use client'

import type { KeyboardEvent } from 'react'

import { MAX_TEXT_LENGTH } from '../../writing/letter'
import { letterChoices, type LetterChoice, type LetterTaskText } from '../letter-task'
import { Box } from './box'
import { german } from './german'

const nameOf = (tasks: readonly LetterTaskText[], at: number) => (tasks.length > 1 ? `${german.task} ${letterChoices[at].toUpperCase()}` : german.task)

/** The pasted tasks, above the sheet, as the exam has them on a paper of their own. Plain text, shown as text. */
export function LetterTasks({ tasks }: { tasks: readonly LetterTaskText[] }) {
  return (
    <div className="as-tasks" lang="de">
      {tasks.map((task, at) => (
        <section aria-label={nameOf(tasks, at)} className="space-y-2 rounded-xl border border-border bg-surface p-4 text-foreground" key={letterChoices[at]}>
          <h3 className="font-semibold">{nameOf(tasks, at)}</h3>
          <p className="whitespace-pre-line break-words">{task.situation}</p>
          <ul className="list-disc break-words pl-5">{task.points.map((point, index) => <li key={index}>{point}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}

const move = (event: KeyboardEvent<HTMLSpanElement>) => {
  if (!['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'].includes(event.key)) return
  event.preventDefault()
  const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  radios.find((radio) => radio !== event.target && !radio.disabled)?.focus()
}

/**
 * The page of Schreiben on the sheet (#260): the box A or B, and the lines. Without `onChoose` the boxes stand as they
 * are, and without `onType` so do the lines. On paper (`isPrinted`) the text is no field: its lines go on as far as
 * it does, over more pages where it is long (#261).
 */
export function SchreibenPage({ chosen, isBusy = false, isPrinted = false, onChoose, onType, tasks, text }: {
  chosen: LetterChoice | null
  /** While nothing can be changed for a moment, or any more. */
  isBusy?: boolean
  isPrinted?: boolean
  onChoose?: (choice: LetterChoice) => void
  onType?: (text: string) => void
  /** How many there are: one has only the box A, which needs no cross. */
  tasks: number
  /** Null where the lines can not be shown now. */
  text: null | string
}) {
  const shown = tasks === 1 ? 'a' : chosen
  return (
    <div className={isPrinted ? 'as-grid as-writing' : 'as-grid'}>
      <div className="as-sch">
        <h3>{german.writingPage}</h3>
        <span className="as-choice">
          <span aria-hidden="true">{german.taskQuestion}</span>
          <span aria-label={german.taskQuestion} onKeyDown={move} role="radiogroup">
            {letterChoices.map((choice, at) => (
              <button
                aria-checked={shown === choice}
                className="as-abox"
                disabled={at >= tasks}
                key={choice}
                onClick={onChoose && tasks > 1 ? () => onChoose(choice) : undefined}
                role="radio"
                tabIndex={choice === (shown ?? 'a') ? 0 : -1}
                type="button"
              >
                <Box state={shown === choice ? 'crossed' : 'empty'} />
                {choice.toUpperCase()}
              </button>
            ))}
          </span>
        </span>
      </div>
      {isPrinted ? <div className="as-written" lang="de">{text}</div> : text === null ? null : (
        <textarea
          aria-label={german.letter}
          autoCapitalize="sentences"
          autoComplete="off"
          autoCorrect="off"
          className="as-lines"
          lang="de"
          maxLength={MAX_TEXT_LENGTH}
          onChange={onType ? (event) => onType(event.target.value) : undefined}
          readOnly={!onType || isBusy}
          spellCheck={false}
          value={text}
        />
      )}
    </div>
  )
}
