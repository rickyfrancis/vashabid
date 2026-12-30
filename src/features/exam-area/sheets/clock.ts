import { isOver, msLeft, type Changes } from '../item-tasks/rules'
import { questionOf, type SheetPart } from './table'

/**
 * The exam clock of an answer sheet (#260), pure: Lesen and Schreiben each have the exam's time from when the learner
 * begins it, by the server's clock. Hören has none: the recording is the clock. A part whose time is over is locked, the
 * rest of the sheet goes on.
 */
export const clockedParts = ['lesen', 'schreiben'] as const
export type ClockedPart = (typeof clockedParts)[number]

export const clockMinutes: Record<ClockedPart, number> = { lesen: 45, schreiben: 30 }

/** The clocks of a sheet that has them: the parts that are begun, with when and until when. */
export type Clocks = Partial<Record<ClockedPart, { endsAt: string; startedAt: string }>>

/** What of a sheet a clock can run for. */
export const clockedPartsOf = (parts: readonly SheetPart[], hasLetter: boolean): ClockedPart[] =>
  clockedParts.filter((each) => (each === 'lesen' ? parts.some((part) => part.startsWith('lesen-')) : hasLetter))

/** The clocks with this part begun; the same ones where it has begun already. `factor` shortens the time in tests. */
export function beginClock(clocks: Clocks, part: ClockedPart, now: Date, factor = 1): Clocks {
  if (clocks[part]) return clocks
  const endsAt = new Date(now.getTime() + clockMinutes[part] * 60_000 * factor)
  return { ...clocks, [part]: { endsAt: endsAt.toISOString(), startedAt: now.toISOString() } }
}

const endOf = (clocks: Clocks | undefined, part: ClockedPart): Date | null => {
  const clock = clocks?.[part]
  return clock ? new Date(clock.endsAt) : null
}

/** Null where the part is not begun. */
export function clockMsLeft(clocks: Clocks | undefined, part: ClockedPart, now: Date): null | number {
  const end = endOf(clocks, part)
  return end && msLeft(end, now)
}

/** Whether nothing of the part is taken any more: its time is over, and the grace too. */
export const isLocked = (clocks: Clocks | undefined, part: ClockedPart, now: Date): boolean => isOver(endOf(clocks, part), now)

/** Of changes by question number, those that are taken and the numbers whose part is locked. */
export function splitByClock<Value>(changes: Changes<Value>, clocks: Clocks | undefined, now: Date): { refused: string[]; taken: Changes<Value> } {
  const locked = isLocked(clocks, 'lesen', now)
  const isRefused = (number: string) => locked && questionOf(Number(number))?.area === 'lesen'
  return {
    refused: Object.keys(changes).filter(isRefused),
    taken: Object.fromEntries(Object.entries(changes).filter(([number]) => !isRefused(number))),
  }
}
