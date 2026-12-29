import type { AnswerKey } from './check'
import { isSheetLook } from './looks'
import { partsOf } from './input'
import { acceptedLetters, sheetParts, type SheetPart } from './table'
import type { SheetData, SheetHeader } from './types'

/** What is stored as JSON, read into its type: what has another shape is left out. */

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {})
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const moment = (value: unknown) => (typeof value === 'string' ? value : null)

export function parseSheet(json: unknown): SheetData {
  const stored = record(json)
  const header = record(stored.header)
  return {
    ...(stored as Partial<SheetData>),
    filled: record(stored.filled) as SheetData['filled'],
    handedInAt: moment(stored.handedInAt),
    header: Object.fromEntries((['birthDate', 'centre', 'firstName', 'surname', 'town'] as const).map((field) => [field, text(header[field])])) as unknown as SheetHeader,
    look: isSheetLook(stored.look) ? stored.look : 'teal',
    parts: partsOf(stored.parts),
    said: record(stored.said) as SheetData['said'],
    saidAt: record(stored.saidAt) as SheetData['saidAt'],
    signedAt: moment(stored.signedAt),
    unsure: Array.isArray(stored.unsure) ? stored.unsure.filter((number): number is number => typeof number === 'number') : [],
  }
}

/** A test's parts as stored: the ones of the sheet among them. */
export const parseParts = (json: unknown): SheetPart[] => sheetParts.filter((part) => Array.isArray(json) && json.includes(part))

/** A key, as the site has learned it or an admin has written it: entries of another shape count as unknown. */
export function parseKey(json: unknown): AnswerKey {
  return Object.fromEntries(
    Object.entries(record(json)).flatMap(([number, entry]) => {
      const letters = acceptedLetters(Number(number))
      const { right, wrong } = record(entry)
      if (typeof right === 'string' && letters.includes(right)) return [[number, { right }]]
      const known = Array.isArray(wrong) ? letters.filter((letter) => wrong.includes(letter)) : []
      return known.length > 0 ? [[number, { wrong: known }]] : []
    }),
  )
}
