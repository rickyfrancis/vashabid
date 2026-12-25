import type { ExamPart } from '@/features/exam/parts'
import { examPath } from '@/features/exams/paths'

/** The area a part belongs to, for the colour of its card. */
export type ContinueArea = 'hoeren' | 'lesen'

/** A part that has a name of its own in the interface: all but the letter. */
export type NamedPart = Exclude<ExamPart, 'schreiben'>

export interface Continue {
  /** How many of its items are answered, of `total`; 0 of 0 for a mock exam. */
  answered: number
  area: ContinueArea | null
  href: string
  /** Null for a mock exam, which has all parts. */
  part: NamedPart | null
  total: number
}

type Open = { open: readonly { answered: number; attempt: number; part: ExamPart; total: number }[] }

// Reading and listening attempts are never of the letter.
const named = (part: ExamPart) => part as NamedPart

/**
 * The unfinished task Today offers first (#174): a mock exam that is open, else an open reading attempt, else a listening
 * one. Writing and speaking keep their drafts on their own pages and are in the plan.
 */
export function continueOf({ listening, mock, reading }: { listening: Open; mock: null | number; reading: Open }): Continue | null {
  if (mock !== null) return { answered: 0, area: null, href: examPath('dtz-b1', 'mock', mock), part: null, total: 0 }
  const [read] = reading.open
  if (read) return { answered: read.answered, area: 'lesen', href: examPath('dtz-b1', 'practise', 'reading', 'attempt', read.attempt), part: named(read.part), total: read.total }
  const [heard] = listening.open
  if (heard) return { answered: heard.answered, area: 'hoeren', href: examPath('dtz-b1', 'practise', 'listening', 'attempt', heard.attempt), part: named(heard.part), total: heard.total }
  return null
}
