import type { ExamPart } from '@/features/exam/parts'
import { examPath } from '@/features/exams/paths'
import type { SheetPart } from '../sheets/table'
import type { OpenSheet } from '../sheets/types'

/** The area a part belongs to, for the colour of its card. */
export type ContinueArea = 'hoeren' | 'lesen'

/** A part that has a name of its own in the interface: all but the letter. */
export type NamedPart = Exclude<ExamPart, 'schreiben'>

export interface Continue {
  /** How many of its items are answered, of `total`; 0 of 0 for a mock exam. */
  answered: number
  area: ContinueArea | null
  href: string
  /** Null for a mock exam, which has all parts, and for an answer sheet, which names its own. */
  part: NamedPart | null
  /** An open answer sheet of a test from outside (#259). */
  sheet?: { handedIn: boolean; letter?: boolean; name: string; parts: readonly SheetPart[] }
  total: number
}

type Open = { open: readonly { answered: number; attempt: number; part: ExamPart; total: number }[] }

// Reading and listening attempts are never of the letter.
const named = (part: ExamPart) => part as NamedPart

/** A sheet of one area has that area's colour; one of both has none. */
const areaOf = (parts: readonly SheetPart[]): ContinueArea | null => {
  const [area, other] = new Set(parts.map((part): ContinueArea => (part.startsWith('hoeren') ? 'hoeren' : 'lesen')))
  return other ? null : (area ?? null)
}

/**
 * The unfinished task Today offers first (#174): a mock exam that is open, else an open reading attempt, else a listening
 * one. An open answer sheet (#259) comes before them where it was begun later than every one of those: all are rows of
 * one table, so the higher id is the later. Writing and speaking keep their drafts on their own pages and are in the plan.
 */
export function continueOf({ listening, mock, reading, sheet }: { listening: Open; mock: null | number; reading: Open; sheet?: OpenSheet }): Continue | null {
  if (mock !== null) return { answered: 0, area: null, href: examPath('dtz-b1', 'mock', mock), part: null, total: 0 }
  const [read] = reading.open
  const [heard] = listening.open
  const task = read ?? heard
  if (sheet && [...reading.open, ...listening.open].every(({ attempt }) => sheet.id > attempt)) {
    const { handedIn, id, letter, parts, test } = sheet
    return { answered: 0, area: areaOf(parts), href: examPath('dtz-b1', 'practise', 'sheets', id), part: null, sheet: { handedIn, ...(letter ? { letter } : {}), name: test.name, parts }, total: 0 }
  }
  if (!task) return null
  const [area, page] = read ? (['lesen', 'reading'] as const) : (['hoeren', 'listening'] as const)
  return { answered: task.answered, area, href: examPath('dtz-b1', 'practise', page, 'attempt', task.attempt), part: named(task.part), total: task.total }
}
