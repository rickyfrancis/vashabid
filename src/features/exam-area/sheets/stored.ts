import type { AnsweredAt, KeptAnswers } from '../item-tasks/rules'
import { otherOf, type AnswerKey, type KeyEntry, type Said, type SheetAnswers } from './check'
import { clockedParts, type Clocks } from './clock'
import { letterChoices, parseLetterTasks } from './letter-task'
import { isSheetLook } from './looks'
import { partsOf } from './input'
import type { Mark } from './pen'
import { parseReasons } from './reasons'
import { acceptedLetters, questionOf, sheetParts, type SheetPart } from './table'
import type { SheetData, SheetHeader } from './types'

/** The crossed and filled boxes, the flags and the moments in the video, number by number, from what an attempt stores of them. */
export function marksOf({ answeredAt, answers, sheet }: { answeredAt: AnsweredAt; answers: SheetAnswers; sheet: SheetData }): KeptAnswers<Mark> {
  return {
    answeredAt,
    answers: Object.fromEntries(
      Object.keys(answeredAt).map((number) => {
        const videoAt = sheet.videoAt?.[number]
        const mark: Mark = { answer: answers[number] ?? null, filled: sheet.filled[number] ?? [], unsure: sheet.unsure.includes(Number(number)) }
        return [number, videoAt === undefined ? mark : { ...mark, videoAt }]
      }),
    ),
  }
}

/** The way back: the letters are the attempt's answers, the filled boxes, flags and moments belong to the sheet. */
export function storedMarks({ answeredAt, answers }: KeptAnswers<Mark>) {
  const marks = Object.entries(answers)
  return {
    answeredAt,
    answers: Object.fromEntries(marks.map(([number, { answer }]) => [number, answer])),
    filled: Object.fromEntries(marks.flatMap(([number, { filled }]) => (filled.length > 0 ? [[number, filled]] : []))),
    unsure: marks.flatMap(([number, { unsure }]) => (unsure ? [Number(number)] : [])),
    videoAt: Object.fromEntries(marks.flatMap(([number, { videoAt }]) => (videoAt === undefined ? [] : [[number, videoAt]]))),
  }
}

/** The statements that stand: those taken back are left out. */
export const statementsOf = (said: SheetData['said']): Said => Object.fromEntries(Object.entries(said).flatMap(([number, statement]) => (statement ? [[number, statement]] : [])))

/** What is stored as JSON, read into its type: what has another shape is left out. */

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {})
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const moment = (value: unknown) => (typeof value === 'string' ? value : null)

/** The clocks as stored; undefined for a sheet without them. */
function parseClocks(value: unknown): Clocks | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  return Object.fromEntries(
    clockedParts.flatMap((part) => {
      const { endsAt, startedAt } = record(record(value)[part])
      return typeof endsAt === 'string' && typeof startedAt === 'string' ? [[part, { endsAt, startedAt }]] : []
    }),
  )
}

function parseSheetLetter(value: unknown): SheetData['letter'] {
  const { chosen, tasks } = record(value)
  const read = parseLetterTasks(tasks)
  return read ? { chosen: letterChoices.find((choice) => choice === chosen) ?? null, tasks: read } : undefined
}

export function parseSheet(json: unknown): SheetData {
  const stored = record(json)
  const header = record(stored.header)
  return {
    ...(stored as Partial<SheetData>),
    clocks: parseClocks(stored.clocks),
    letter: parseSheetLetter(stored.letter),
    filled: record(stored.filled) as SheetData['filled'],
    handedInAt: moment(stored.handedInAt),
    leftOut: stored.leftOut === true,
    header: Object.fromEntries((['birthDate', 'centre', 'firstName', 'surname', 'town'] as const).map((field) => [field, text(header[field])])) as unknown as SheetHeader,
    look: isSheetLook(stored.look) ? stored.look : 'teal',
    parts: partsOf(stored.parts),
    reasons: parseReasons(stored.reasons),
    said: record(stored.said) as SheetData['said'],
    saidAt: record(stored.saidAt) as SheetData['saidAt'],
    signedAt: moment(stored.signedAt),
    unsure: Array.isArray(stored.unsure) ? stored.unsure.filter((number): number is number => typeof number === 'number') : [],
    videoAt: record(stored.videoAt) as SheetData['videoAt'],
  }
}

/**
 * The `parts` JSON of a test: the Teile it covers, and whether an admin has taken a prepared test from the list (#261).
 * A list of Teile alone, as earlier rows and the admin area write it, is a listed test. Nothing else reads this JSON.
 */
export function parseTestParts(json: unknown): { parts: SheetPart[]; unlisted: boolean } {
  const stored = record(json)
  const list = Array.isArray(json) ? json : stored.parts
  return { parts: sheetParts.filter((part) => Array.isArray(list) && list.includes(part)), unlisted: stored.unlisted === true }
}

/** The way back: a listed test is stored as its list alone. */
export const storedTestParts = (parts: readonly SheetPart[], unlisted: boolean) => (unlisted ? { parts, unlisted } : parts)

/** A test's parts as stored: the ones of the sheet among them. */
export const parseParts = (json: unknown): SheetPart[] => parseTestParts(json).parts

/**
 * A key, as the site has learned it or an admin has written it: entries of another shape count as unknown. Of richtig and
 * falsch, to know one as wrong is to know the other as right.
 */
export function parseKey(json: unknown): AnswerKey {
  return Object.fromEntries(
    Object.entries(record(json)).flatMap(([number, entry]): [string, KeyEntry][] => {
      const letters = acceptedLetters(Number(number))
      const { right, wrong } = record(entry)
      if (typeof right === 'string' && letters.includes(right)) return [[number, { right }]]
      const known = Array.isArray(wrong) ? letters.filter((letter) => wrong.includes(letter)) : []
      if (known.length === 1 && questionOf(Number(number))?.kind === 'rf') return [[number, { right: otherOf(Number(number), known[0]) }]]
      return known.length > 0 ? [[number, { wrong: known }]] : []
    }),
  )
}
