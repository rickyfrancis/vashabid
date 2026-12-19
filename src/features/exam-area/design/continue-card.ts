import type { ExamPart } from '@/features/exam/parts'

/** The area a part belongs to, for the colour of its card. */
export type ContinueArea = 'hoeren' | 'lesen'

/** A part that has a name of its own in the interface: all but the letter. */
export type NamedPart = Exclude<ExamPart, 'schreiben'>

export interface Continue {
  area: ContinueArea | null
  href: string
  /** Null for a mock exam, which has all parts. */
  part: NamedPart | null
}

type Open = { open: readonly { attempt: number; part: ExamPart }[] }

// Reading and listening attempts are never of the letter.
const named = (part: ExamPart) => part as NamedPart

/**
 * The unfinished task Today offers first (#174): a mock exam that is open, else an open reading attempt, else a listening
 * one. Writing and speaking keep their drafts on their own pages and are in the plan.
 */
export function continueOf({ listening, mock, reading }: { listening: Open; mock: null | number; reading: Open }): Continue | null {
  if (mock !== null) return { area: null, href: `/exam/mock/${mock}`, part: null }
  const [read] = reading.open
  if (read) return { area: 'lesen', href: `/exam/practise/reading/attempt/${read.attempt}`, part: named(read.part) }
  const [heard] = listening.open
  if (heard) return { area: 'hoeren', href: `/exam/practise/listening/attempt/${heard.attempt}`, part: named(heard.part) }
  return null
}
