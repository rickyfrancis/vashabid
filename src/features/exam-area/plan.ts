import type { ExamPart } from '@/features/exam/parts'
import type { SpeakingPart } from './speaking/run'
import { dayNumber, type Day } from './days'
import { examPath } from '@/features/exams/paths'

/**
 * What there is to do on a day. It is kept for the day, so that the plan does not move while one works on it; only what is
 * gone is replaced, and what arrives is added.
 */
export interface DayBasis {
  /** Review cards that come up until the day ends, the new ones among them. */
  cards: number
  /** The next grammar topic. */
  grammar: { name: string; slug: string } | null
  /** A task of *Hören* with its recording, in the part that needs it most (#146). */
  hoeren: { id: number; part: ExamPart } | null
  /** A task of *Lesen*, in the part that needs it most (#139). */
  lesen: { id: number; part: ExamPart } | null
  /** The batch whose sentences there are to read. */
  readingBatch: null | number
  /** Whether there are sentences to repeat. */
  shadowing: boolean
  speaking: { id: number; part: SpeakingPart } | null
  /** The letter task to go on with or to begin (#140). */
  writing: { id: number } | null
  /**
   * The test "Leben in Deutschland" (#152), while there are questions for it and its day has not passed; `first` while its
   * date is before the German test's. A day that began before it has none.
   */
  lid?: { first: boolean } | null
  /**
   * How far each exam area is from B1 (#161), from 0 at B1 to 1 with nothing of it; an area without enough data has
   * none. Kept for the day, so the plan does not move while one works. A day without them plans as before.
   */
  gaps?: PlanGaps
}

export type WeightedKind = 'hoeren' | 'lesen' | 'lid' | 'speaking' | 'writing'
export type PlanGaps = Partial<Record<WeightedKind, number>>

export const planKinds = ['review', 'grammar', 'lesen', 'hoeren', 'speaking', 'writing', 'shadowing', 'reading', 'lid'] as const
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
  // At most 15 minutes, unless the test comes before the German one (#152).
  lid: ({ lid }) => ({ href: lid ? examPath('lid') : null, least: 5, most: lid?.first ? 30 : 15 }),
  hoeren: ({ hoeren }) => ({ href: hoeren ? examPath('dtz-b1', 'practise', 'listening', hoeren.id) : null, least: 10, most: 20 }),
  lesen: ({ lesen }) => ({ href: lesen ? examPath('dtz-b1', 'practise', 'reading', lesen.id) : null, least: 10, most: 20 }),
  reading: ({ readingBatch }) => ({ href: readingBatch === null ? null : `/batches/${readingBatch}/reading`, least: 5, most: 15 }),
  review: ({ cards }) => {
    const needed = Math.ceil(cards / CARDS_PER_MINUTE)
    return { href: cards > 0 ? '/review' : null, least: Math.min(5, needed), most: Math.min(40, needed) }
  },
  shadowing: ({ shadowing }) => ({ href: shadowing ? '/shadowing' : null, least: 5, most: 15 }),
  speaking: ({ speaking }) => ({ href: speaking && examPath('dtz-b1', 'practise', 'speaking', speaking.id), least: 10, most: 20 }),
  writing: ({ writing }) => ({ href: writing && examPath('dtz-b1', 'practise', 'writing', writing.id), least: 15, most: 40 }),
}

/** The fewest minutes worth giving to anything, where there is no time for its usual ones. */
const SHORTEST = 5

/** What every day has, before the rest takes turns: reviews wait for nobody, and speaking is never left out (#149). */
const everyDay: readonly PlanKind[] = ['review', 'speaking']

/**
 * In which order a day gives its time away: what every day has, then the rest takes turns from day to day. "Leben in
 * Deutschland" takes part only while there is something of it, so that the turns of everything else stay as they were.
 */
function turnsOn(day: Day, basis: DayBasis): PlanKind[] {
  const others = planKinds.filter((kind) => !everyDay.includes(kind) && (kind !== 'lid' || basis.lid))
  const turn = dayNumber(day) % others.length
  return [...everyDay, ...others.slice(turn), ...others.slice(0, turn)]
}

interface PlannedDay {
  basis: DayBasis
  day: Day
  /** What has been ticked today, also if the tick was taken back: it stays, whatever happens to the time. */
  held?: readonly PlanKind[]
  minutes: number
  shortDay: boolean
  /** What the plan has shown today (`shownKinds`). It goes before whatever arrives later. */
  shown?: readonly PlanKind[]
}

/**
 * The plan for a day, from nothing but what is passed in. Reviews come first, then speaking, which is there every day;
 * the rest takes turns, so with little time everything has its day: whatever has the turn makes do with the time there is. First each gets its fewest minutes while
 * they fit, then the time that is left is handed out in the same order. Earlier days play no part: nothing piles up.
 */
export function planDay({ basis, day, held = [], minutes, shortDay, shown = [] }: PlannedDay): PlanEntry[] {
  const time = shortDay ? Math.floor(minutes / 2) : minutes
  const turns = turnsOn(day, basis)
  const order = [...new Set([...shown, ...turns])].filter((kind) => rules[kind](basis).href !== null)
  const first = order.find((kind) => !everyDay.includes(kind))

  /** `squeezed` are in the plan in any case, if need be with a share of the time. */
  const choose = (kinds: readonly PlanKind[], squeezed: readonly PlanKind[]) => {
    let free = time
    let toSqueeze = squeezed.length
    const chosen: (PlanEntry & { least: number; most: number })[] = []
    for (const kind of kinds) {
      const { href, least, most } = rules[kind](basis)
      // Speaking leaves half of the time there is to whatever has the turn.
      let needed =
        kind === first ? Math.min(least, Math.max(SHORTEST, free)) : kind === 'speaking' ? Math.min(least, Math.max(SHORTEST, Math.floor(free / 2))) : least
      if (squeezed.includes(kind)) needed = Math.max(1, Math.min(least, SHORTEST, Math.floor(free / toSqueeze--)))
      else if (needed > free) continue
      chosen.push({ href: href!, kind, least, minutes: needed, most })
      free -= needed
    }
    const give = (entry: { minutes: number }, most: number) => {
      const more = Math.max(0, Math.min(most - entry.minutes, free))
      entry.minutes += more
      free -= more
    }
    for (const entry of chosen.sort(handOut(turns, basis.gaps))) give(entry, mostOf(entry, basis.gaps))
    // What is still free goes to each up to its usual most, the areas at B1 last: the day keeps its minutes.
    for (const entry of [...chosen].sort((a, b) => Number(gapOf(a.kind, basis.gaps) === 0) - Number(gapOf(b.kind, basis.gaps) === 0))) give(entry, entry.most)
    return chosen
  }

  let chosen = choose(order, [])
  const stays = order.filter((kind) => held.includes(kind))
  if (stays.some((kind) => !chosen.some((entry) => entry.kind === kind))) {
    chosen = choose([...stays, ...order.filter((kind) => !stays.includes(kind))], stays)
  }
  return planKinds.flatMap((kind) => chosen.filter((entry) => entry.kind === kind).map(({ href, minutes: long }) => ({ href, kind, minutes: long })))
}

const gapOf = (kind: PlanKind, gaps: PlanGaps | undefined): number | undefined => gaps?.[kind as WeightedKind]

/**
 * In which order the time that is left is handed out: the reviews first, as always; then the areas furthest from B1, the
 * furthest first; then the rest in its turn.
 */
function handOut(turns: readonly PlanKind[], gaps: PlanGaps | undefined) {
  const rank = (kind: PlanKind) => (kind === 'review' ? 0 : (gapOf(kind, gaps) ?? 0) > 0 ? 1 : 2)
  return (a: { kind: PlanKind }, b: { kind: PlanKind }) =>
    rank(a.kind) - rank(b.kind) || (gapOf(b.kind, gaps) ?? 0) - (gapOf(a.kind, gaps) ?? 0) || turns.indexOf(a.kind) - turns.indexOf(b.kind)
}

/**
 * The most minutes an entry gets (#161): an area at B1 only its fewest, an area with a gap more the larger the gap.
 * "Leben in Deutschland" keeps its own limit whatever its gap.
 */
function mostOf({ kind, least, most }: { kind: PlanKind; least: number; most: number }, gaps: PlanGaps | undefined): number {
  const gap = gapOf(kind, gaps)
  if (gap === undefined) return most
  if (gap === 0) return least
  return kind === 'lid' ? most : Math.round(most * (1 + Math.min(1, gap)))
}

/**
 * What the plan has shown today, in the order in which it came, with these entries. What there is nothing of any more
 * loses its place. Only so can `planDay` let nothing push out what somebody has already seen.
 */
export function shownKinds(day: Day, basis: DayBasis, shown: readonly PlanKind[], entries: readonly PlanEntry[]): PlanKind[] {
  const arrived = turnsOn(day, basis).filter((kind) => entries.some((entry) => entry.kind === kind))
  return [...new Set([...shown.filter((kind) => rules[kind](basis).href !== null), ...arrived])]
}

/** What there would be to do besides these entries, with the fewest minutes it usually needs. */
export function leftOut(basis: DayBasis, entries: readonly PlanEntry[]): { kind: PlanKind; minutes: number }[] {
  return planKinds.flatMap((kind) => {
    const { href, least } = rules[kind](basis)
    return href === null || entries.some((entry) => entry.kind === kind) ? [] : [{ kind, minutes: least }]
  })
}
