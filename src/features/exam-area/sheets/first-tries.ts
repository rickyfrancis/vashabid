import type { SheetPart } from './table'

/** What says when a finished sheet's Teile were tried. */
export interface FinishedTry {
  finishedAt: Date
  id: number
  parts: readonly SheetPart[]
  /** What says which test it is of: its source, which a learner's own test and a prepared one of it share (#261). */
  source: string
}

/**
 * Which Teile of each finished sheet were tried for the first time, by sheet: those that no sheet of the same source
 * finished before it had (#259). A sheet that is left out was tried all the same. A correction keeps when a sheet was
 * finished, so it never changes the order. The one place that says what a first try is: the sheet's stored
 * `attempt_number` speaks of the sheet as a whole.
 */
export function firstTries(sheets: readonly FinishedTry[]): Map<number, SheetPart[]> {
  const tried = new Map<string, Set<SheetPart>>()
  const first = new Map<number, SheetPart[]>()
  for (const { id, parts, source } of [...sheets].sort((one, other) => one.finishedAt.getTime() - other.finishedAt.getTime() || one.id - other.id)) {
    const before = tried.get(source) ?? new Set<SheetPart>()
    first.set(id, parts.filter((part) => !before.has(part)))
    tried.set(source, new Set([...before, ...parts]))
  }
  return first
}
