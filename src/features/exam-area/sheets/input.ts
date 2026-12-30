import type { Day } from '../days'
import type { Changes } from '../item-tasks/rules'
import { cleanStatement, type Statement, type Correction } from './check'
import { clockedPartsOf } from './clock'
import { parseLetterTasks, type LetterTaskText } from './letter-task'
import { cleanMark, type Mark } from './pen'
import { sourceOf, type TestSource } from './source'
import { acceptedLetters, questionsOf, sheetParts, type SheetPart } from './table'
import type { SheetHeader, StartField } from './types'

export const maxLengths = { centre: 100, firstName: 60, name: 120, surname: 60, town: 100 } as const

/** A test from outside, as it is begun: one the learner has, or one they enter now. */
export type StartTest = { id: number } | (TestSource & { name: string })

export interface Start {
  /** Whether the sheet has the exam clock (#260). */
  clock: boolean
  header: SheetHeader
  /** The letter tasks of Schreiben (#260), A and perhaps B; null where the sheet has no Schreiben. */
  letter: LetterTaskText[] | null
  parts: SheetPart[]
  test: StartTest
}

/** Postgres' `integer`, which ids are. */
export const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** A birth date: a day of the calendar, not before 1900 and not after today. */
const isBirthDate = (value: string, today: Day) =>
  /^(?:19|20)\d\d-\d\d-\d\d$/.test(value) && value <= today && new Date(`${value}T00:00:00.000Z`).toJSON()?.startsWith(value) === true

/** Of what the browser sends of the boxes, the changes that can be ones to the questions of this sheet, by number. */
export function cleanMarkChanges(sent: unknown, parts: readonly SheetPart[]): Changes<Mark> {
  return cleanChangesOf(sent, parts, cleanMark, (mark) => mark)
}

/** The statements of a check; null takes one back. */
export function cleanSaidChanges(sent: unknown, parts: readonly SheetPart[]): Changes<null | Statement> {
  // Wrapped, since null is a value here and not a refusal.
  return cleanChangesOf(sent, parts, (number, value) => {
    const statement = value === null ? null : cleanStatement(number, value)
    return value === null || statement ? { statement } : null
  }, ({ statement }) => statement)
}

/** The statements of a correction of a finished check, by number, each with the right letter its page showed. */
export function cleanSaid(sent: unknown, parts: readonly SheetPart[]): Record<string, Correction> {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
  return Object.fromEntries(
    questionsOf(parts).flatMap(({ number }) => {
      const value = (sent as Record<string, unknown>)[number]
      const statement = cleanStatement(number, value)
      if (!statement) return []
      const { showed } = value as { showed?: unknown }
      const isShown = showed === null || (typeof showed === 'string' && acceptedLetters(number).includes(showed))
      return [[String(number), isShown ? { ...statement, showed } : statement]]
    }),
  )
}

/** The changes sent for the sheet's numbers, each with when it was made, whose value `clean` takes. */
function cleanChangesOf<Checked, Value>(sent: unknown, parts: readonly SheetPart[], check: (number: number, value: unknown) => Checked | null, valueOf: (checked: Checked) => Value): Changes<Value> {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
  return Object.fromEntries(
    questionsOf(parts).flatMap(({ number }) => {
      const { answer, at } = ((sent as Record<string, unknown>)[number] ?? {}) as { answer?: unknown; at?: unknown }
      if (answer === undefined || !Number.isSafeInteger(at) || (at as number) <= 0) return []
      const checked = check(number, answer)
      return checked === null ? [] : [[String(number), { answer: valueOf(checked), at: at as number }]]
    }),
  )
}

/** These Teile of the sheet, in its order; none of anything else. */
export function partsOf(sent: unknown): SheetPart[] {
  if (!Array.isArray(sent) || !sent.every((part) => (sheetParts as readonly unknown[]).includes(part))) return []
  return sheetParts.filter((part) => sent.includes(part))
}

/**
 * What the start page sends, checked: a test (`test`, its id, or `entry` and `name`), the parts of Hören and Lesen, the
 * letter tasks of Schreiben, whether the clock runs, and the head.
 */
export function parseStart(sent: unknown, today: Day): { errors: Partial<Record<StartField, true>> } | { start: Start } {
  const input = (typeof sent === 'object' && sent !== null ? sent : {}) as Record<string, unknown>
  const errors: Partial<Record<StartField, true>> = {}

  const header: SheetHeader = {
    birthDate: textOf(input.birthDate),
    centre: textOf(input.centre),
    firstName: textOf(input.firstName),
    surname: textOf(input.surname),
    town: textOf(input.town),
  }
  for (const field of ['centre', 'firstName', 'surname', 'town'] as const) if (header[field].length > maxLengths[field]) errors[field] = true
  if (header.birthDate !== '' && !isBirthDate(header.birthDate, today)) errors.birthDate = true

  const parts = partsOf(input.parts)
  const hasLetter = input.letter !== undefined && input.letter !== null
  const letter = hasLetter ? parseLetterTasks(input.letter) : null
  if (hasLetter && !letter) errors.letter = true
  // Schreiben alone is a sheet; anything sent as parts that is none is not.
  if (parts.length === 0 && (!hasLetter || (Array.isArray(input.parts) && input.parts.length > 0))) errors.parts = true

  let test: null | StartTest = null
  if (input.test !== undefined) {
    if (isId(input.test)) test = { id: input.test }
    else errors.entry = true
  } else {
    const name = textOf(input.name)
    if (name === '' || name.length > maxLengths.name) errors.name = true
    const source = sourceOf(textOf(input.entry), name)
    if (!source) errors.entry = true
    else test = { ...source, name }
  }

  if (Object.keys(errors).length > 0 || !test) return { errors }
  const clock = input.clock === true && clockedPartsOf(parts, letter !== null).length > 0
  return { start: { clock, header, letter, parts, test } }
}
