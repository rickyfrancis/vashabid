import 'server-only'

import { isDeepStrictEqual } from 'node:util'

import { daysLeft, siteDay, type Day } from './days'
import { DEFAULT_MINUTES_PER_DAY } from './minutes'
import { leftOut, planDay, planKinds, type DayBasis, type PlanEntry, type PlanKind } from './plan'
import { isDay, type ExamProfileInput } from './profile-input'
import type { PayloadExamProfiles } from './profile-repository'

/** What a plan's entry is about, as far as its name needs it. */
export type TodayEntry = PlanEntry & { ticked: boolean }

export interface TodayView {
  basis: DayBasis
  day: Day
  /** Null without a date; 0 on the day of the exam, less after it. */
  daysLeft: null | number
  entries: TodayEntry[]
  /** What there is no time for today, with the minutes it needs. */
  leftOut: { kind: PlanKind; minutes: number }[]
  /** The minutes today's plan may take. */
  minutes: number
  profile: ExamProfileInput
  shortDay: boolean
}

/**
 * What there is to do now, from the parts of the site that know it. `kept` is what the day's plan has: it stays while
 * it is still there.
 */
export interface DaySource {
  /** All cards that come up until that day ends. */
  cards(day: Day): Promise<number>
  grammar(kept: DayBasis['grammar']): Promise<DayBasis['grammar']>
  readingBatch(kept: DayBasis['readingBatch']): Promise<DayBasis['readingBatch']>
  shadowing(): Promise<boolean>
  speaking(day: Day, kept: DayBasis['speaking']): Promise<DayBasis['speaking']>
}

const nothingYet: DayBasis = { cards: 0, grammar: null, readingBatch: null, shadowing: false, speaking: null }

/** The page Today (#136). */
export class TodayService {
  constructor(
    private readonly profiles: PayloadExamProfiles,
    private readonly source: DaySource,
  ) {}

  async today(now: Date): Promise<TodayView> {
    const day = siteDay(now)
    let stored = await this.profiles.find()
    if (stored?.planned?.day === day) {
      const { basis: before, ticked } = stored.planned
      const basis = await this.basisOf(day, before, ticked)
      if (!isDeepStrictEqual(basis, before)) {
        await this.profiles.changeBasis(day, basis)
        stored = await this.profiles.find()
      }
    } else {
      await this.profiles.beginDay(day, await this.basisOf(day, nothingYet, []))
      stored = await this.profiles.find()
    }
    if (!stored?.planned) throw new Error('The plan of the day was not kept')

    const { examDate, focus, minutesPerDay, planned } = stored
    const { basis, shortDay, ticked } = planned
    const usual = minutesPerDay ?? DEFAULT_MINUTES_PER_DAY
    const entries = planDay({ basis, day, minutes: usual, shortDay, ticked })
    return {
      basis,
      day,
      daysLeft: examDate === null ? null : daysLeft(examDate, now),
      entries: entries.map((entry) => ({ ...entry, ticked: ticked.includes(entry.kind) })),
      leftOut: leftOut(basis, entries),
      minutes: shortDay ? Math.floor(usual / 2) : usual,
      profile: { examDate, focus, minutesPerDay },
      shortDay,
    }
  }

  /** What was ticked stays as it was; the rest is asked for what is still there. Cards are only counted while there are none. */
  private async basisOf(day: Day, kept: DayBasis, ticked: readonly string[]): Promise<DayBasis> {
    const done = (kind: PlanKind) => ticked.includes(kind)
    const { source } = this
    const [cards, grammar, readingBatch, shadowing, speaking] = await Promise.all([
      kept.cards > 0 ? kept.cards : source.cards(day),
      done('grammar') ? kept.grammar : source.grammar(kept.grammar),
      done('reading') ? kept.readingBatch : source.readingBatch(kept.readingBatch),
      done('shadowing') ? kept.shadowing : source.shadowing(),
      done('speaking') ? kept.speaking : source.speaking(day, kept.speaking),
    ])
    return { cards, grammar, readingBatch, shadowing, speaking }
  }

  saveProfile(profile: ExamProfileInput): Promise<void> {
    return this.profiles.saveProfile(profile)
  }

  /** Ticks an entry of that day off, or back. Of a day that is over nothing is kept any more. */
  async tick(day: unknown, kind: unknown, ticked: boolean): Promise<void> {
    if (isDay(day) && planKinds.includes(kind as PlanKind)) await this.profiles.tick(day, kind as PlanKind, ticked)
  }

  async setShortDay(day: unknown, shortDay: boolean): Promise<void> {
    if (isDay(day)) await this.profiles.setShortDay(day, shortDay)
  }
}
