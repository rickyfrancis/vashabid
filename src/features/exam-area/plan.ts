import type { SpeakingPart } from './speaking/run'
import { dayNumber, type Day } from './days'

/**
 * What there is to do on a day. It is kept for the day, so that the plan does not move while one works on it; only what is
 * gone is replaced, and what arrives is added.
 */
export interface DayBasis {
  /** Review cards that come up until the day ends, the new ones among them. */
  cards: number
  /** The next grammar topic. */
  grammar: { name: string; slug: string } | null
  /** The batch whose sentences there are to read. */
  readingBatch: null | number
  /** Whether there are sentences to repeat. */
  shadowing: boolean
  speaking: { id: number; part: SpeakingPart } | null
}

export const planKinds = ['review', 'grammar', 'speaking', 'shadowing', 'reading'] as const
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
  reading: ({ readingBatch }) => ({ href: readingBatch === null ? null : `/batches/${readingBatch}/reading`, least: 5, most: 15 }),
  review: ({ cards }) => {
    const needed = Math.ceil(cards / CARDS_PER_MINUTE)
    return { href: cards > 0 ? '/review' : null, least: Math.min(5, needed), most: Math.min(40, needed) }
  },
  shadowing: ({ shadowing }) => ({ href: shadowing ? '/shadowing' : null, least: 5, most: 15 }),
  speaking: ({ speaking }) => ({ href: speaking && `/exam/practise/speaking/${speaking.id}`, least: 10, most: 20 }),
}

/** The fewest minutes worth giving to anything, where there is no time for its usual ones. */
const SHORTEST = 5

interface PlannedDay {
  basis: DayBasis
  day: Day
  minutes: number
  shortDay: boolean
  /** The entries that are ticked off. They keep their place when others arrive during the day. */
  ticked?: readonly string[]
}

/**
 * The plan for a day, from nothing but what is passed in. Reviews come first, as they wait for nobody; the rest takes
 * turns from day to day, so with little time everything has its day: whatever has the turn makes do with the time there
 * is. First each gets its fewest minutes while they fit, then the time that is left is handed out in the same order.
 * Earlier days play no part: nothing piles up.
 */
export function planDay({ basis, day, minutes, shortDay, ticked = [] }: PlannedDay): PlanEntry[] {
  const time = shortDay ? Math.floor(minutes / 2) : minutes
  const others = planKinds.filter((kind) => kind !== 'review')
  const turn = dayNumber(day) % others.length
  const inTurn = [...others.slice(turn), ...others.slice(0, turn)].filter((kind) => rules[kind](basis).href !== null)
  const order: PlanKind[] = ['review', ...inTurn]

  const choose = (kinds: PlanKind[], short: readonly string[]) => {
    let free = time
    const chosen: (PlanEntry & { most: number })[] = []
    for (const kind of kinds) {
      const { href, least, most } = rules[kind](basis)
      const needed = short.includes(kind) ? Math.min(least, SHORTEST) : kind === inTurn[0] ? Math.min(least, Math.max(SHORTEST, free)) : least
      if (href === null || needed > free) continue
      chosen.push({ href, kind, minutes: needed, most })
      free -= needed
    }
    for (const entry of chosen.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
      const more = Math.min(entry.most - entry.minutes, free)
      entry.minutes += more
      free -= more
    }
    return chosen
  }

  let chosen = choose(order, [])
  const done = order.filter((kind) => ticked.includes(kind))
  if (done.some((kind) => !chosen.some((entry) => entry.kind === kind))) {
    chosen = choose([...done, ...order.filter((kind) => !done.includes(kind))], done)
  }
  return planKinds.flatMap((kind) => chosen.filter((entry) => entry.kind === kind).map(({ href, minutes: long }) => ({ href, kind, minutes: long })))
}

/** What there would be to do besides these entries, with the fewest minutes it usually needs. */
export function leftOut(basis: DayBasis, entries: readonly PlanEntry[]): { kind: PlanKind; minutes: number }[] {
  return planKinds.flatMap((kind) => {
    const { href, least } = rules[kind](basis)
    return href === null || entries.some((entry) => entry.kind === kind) ? [] : [{ kind, minutes: least }]
  })
}
