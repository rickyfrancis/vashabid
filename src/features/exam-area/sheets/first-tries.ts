import type { SheetPart } from './table'

/** What a finished sheet has a try at: its Teile, and Schreiben where a letter was written on it (#260). */
export type Tried = SheetPart | 'schreiben'
export const triedOn = (parts: readonly SheetPart[], isWritten: boolean): Tried[] => (isWritten ? [...parts, 'schreiben'] : [...parts])
export const teileOf = (tried: readonly Tried[]): SheetPart[] => tried.filter((each): each is SheetPart => each !== 'schreiben')

/** What says when a finished sheet's Teile were tried. */
export interface FinishedTry {
  finishedAt: Date
  id: number
  parts: readonly Tried[]
  /** What says which test it is of: its source, which a learner's own test and a prepared one of it share (#261). */
  source: string
}

/**
 * Which Teile of each finished sheet were tried for the first time, by sheet: those that no sheet of the same source
 * finished before it had (#259). Schreiben goes as a Teil does. A sheet that is left out was tried all the same. A
 * correction keeps when a sheet was finished, so it never changes the order. The one place that says what a first try
 * is: the sheet's stored `attempt_number` speaks of the sheet as a whole.
 */
export function firstTries(sheets: readonly FinishedTry[]): Map<number, Tried[]> {
  const tried = new Map<string, Set<Tried>>()
  const first = new Map<number, Tried[]>()
  for (const { id, parts, source } of [...sheets].sort((one, other) => one.finishedAt.getTime() - other.finishedAt.getTime() || one.id - other.id)) {
    const before = tried.get(source) ?? new Set<Tried>()
    first.set(id, parts.filter((part) => !before.has(part)))
    tried.set(source, new Set([...before, ...parts]))
  }
  return first
}

/** What a finished sheet says of its tries: `repeat` with the number of the attempt, `partly` with what counted. */
export type TryTold = 'first' | 'partly' | 'repeat'

/**
 * What the learner of a finished sheet is told of its tries (#260): `told` is null where nothing can be claimed yet, and
 * `isLetterCounted` whether Schreiben is among what counted. A first letter counts only once it has points.
 * `letterFirst` is null where no letter was written.
 */
export function toldOfTries(parts: readonly SheetPart[], firstParts: readonly SheetPart[], letterFirst: boolean | null, hasPoints: boolean): { isLetterCounted: boolean; told: null | TryTold } {
  const isLetterCounted = letterFirst === true && hasPoints
  const hasRepeat = firstParts.length < parts.length || letterFirst === false
  if (!hasRepeat) return { isLetterCounted, told: parts.length > 0 || letterFirst !== null ? 'first' : null }
  if (firstParts.length > 0 || isLetterCounted) return { isLetterCounted, told: 'partly' }
  return { isLetterCounted, told: letterFirst === true ? null : 'repeat' }
}
