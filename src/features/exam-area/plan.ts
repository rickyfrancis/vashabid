import type { ExamPart } from '@/features/exam/parts'
import type { SpeakingPart } from './speaking/run'
import { dayNumber, type Day } from './days'

/** What there is to do when a day begins. It is kept for the day, so that the plan does not move while one works on it. */
export interface DayBasis {
  /** Review cards that wait, new words among them. */
  cards: number
  /** The next grammar topic. */
  grammar: { name: string; slug: string } | null
  /** A task of *Lesen*, in the part that needs it most (#139). A day that began before there were any has no such field. */
  lesen?: { id: number; part: ExamPart } | null
  /** The batch whose sentences there are to read. */
  readingBatch: null | number
  /** Whether there are sentences to repeat. */
  shadowing: boolean
  speaking: { id: number; part: SpeakingPart } | null
}

export const planKinds = ['review', 'grammar', 'lesen', 'speaking', 'shadowing', 'reading'] as const
export type PlanKind = (typeof planKinds)[number]

export interface PlanEntry {
  href: string
  kind: PlanKind
  minutes: number
}

const CARDS_PER_MINUTE = 4

/**
 * All rules of the plan: what leads where, and the fewest and most minutes it gets. `href` is null where there is
 * nothing to do.
 */
const rules: Record<PlanKind, (basis: DayBasis) => { href: null | string; least: number; most: number }> = {
  grammar: ({ grammar }) => ({ href: grammar && `/grammar/${grammar.slug}`, least: 15, most: 40 }),
  lesen: ({ lesen }) => ({ href: lesen ? `/exam/practise/reading/${lesen.id}` : null, least: 10, most: 20 }),
  reading: ({ readingBatch }) => ({ href: readingBatch === null ? null : `/batches/${readingBatch}/reading`, least: 5, most: 15 }),
  review: ({ cards }) => {
    const needed = Math.ceil(cards / CARDS_PER_MINUTE)
    return { href: cards > 0 ? '/review' : null, least: Math.min(5, needed), most: Math.min(40, needed) }
  },
  shadowing: ({ shadowing }) => ({ href: shadowing ? '/shadowing' : null, least: 5, most: 15 }),
  speaking: ({ speaking }) => ({ href: speaking && `/exam/practise/speaking/${speaking.id}`, least: 10, most: 20 }),
}

/**
 * The plan for a day, from nothing but what is passed in. Reviews come first, as they wait for nobody; the rest takes
 * turns from day to day, so with little time everything has its day. First each gets its fewest minutes while they fit,
 * then the time that is left is handed out in the same order. Earlier days play no part: nothing piles up.
 */
export function planDay({ basis, day, minutes, shortDay }: { basis: DayBasis; day: Day; minutes: number; shortDay: boolean }): PlanEntry[] {
  let free = shortDay ? Math.floor(minutes / 2) : minutes
  const others = planKinds.filter((kind) => kind !== 'review')
  const turn = dayNumber(day) % others.length

  const chosen: (PlanEntry & { most: number })[] = []
  for (const kind of ['review' as const, ...others.slice(turn), ...others.slice(0, turn)]) {
    const { href, least, most } = rules[kind](basis)
    if (href === null || least > free) continue
    chosen.push({ href, kind, minutes: least, most })
    free -= least
  }
  for (const entry of chosen) {
    const more = Math.min(entry.most - entry.minutes, free)
    entry.minutes += more
    free -= more
  }
  return planKinds.flatMap((kind) => chosen.filter((entry) => entry.kind === kind).map(({ href, minutes: long }) => ({ href, kind, minutes: long })))
}
