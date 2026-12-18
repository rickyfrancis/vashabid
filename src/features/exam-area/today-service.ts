import 'server-only'

import { isDeepStrictEqual } from 'node:util'

import { daysLeft, siteDay, type Day } from './days'
import { DEFAULT_MINUTES_PER_DAY } from './minutes'
import { isMockSuggested } from './mock-rhythm'
import { leftOut, planDay, planKinds, shownKinds, type DayBasis, type PlanEntry, type PlanGaps, type PlanKind } from './plan'
import { isDay, type ExamProfileInput } from './profile-input'
import type { PayloadExamProfiles, StoredExamProfile, StoredPlan } from './profile-repository'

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
  /** Whether a mock exam is suggested today (#161), apart from the plan. */
  mock: boolean
  /** When there are cards to review: now, from that time on (ISO), or not any more today. */
  nextCards: 'now' | null | string
  profile: ExamProfileInput
  shortDay: boolean
  /** Whether the weekly email (#161) is on; null where the site sends no email. */
  weeklyEmail: boolean | null
}

/**
 * What there is to do now, from the parts of the site that know it. `kept` is what the day's plan has: it stays while
 * it is still there.
 */
export interface DaySource {
  /** All cards that come up until that day ends. */
  cards(day: Day): Promise<number>
  /** How far each exam area is from B1 (#161); nothing for an area without enough data. */
  gaps(): Promise<PlanGaps>
  grammar(kept: DayBasis['grammar']): Promise<DayBasis['grammar']>
  hoeren(kept: DayBasis['hoeren']): Promise<DayBasis['hoeren']>
  lesen(kept: DayBasis['lesen']): Promise<DayBasis['lesen']>
  /** The test "Leben in Deutschland" on that day (#152). */
  lid(day: Day): Promise<DayBasis['lid']>
  /** The day the latest mock exam was begun (#151), if any. */
  lastMock(): Promise<Day | null>
  /** When there are cards to review, until that day ends. */
  nextCards(now: Date, day: Day): Promise<'now' | Date | null>
  readingBatch(kept: DayBasis['readingBatch']): Promise<DayBasis['readingBatch']>
  shadowing(): Promise<boolean>
  speaking(day: Day, kept: DayBasis['speaking']): Promise<DayBasis['speaking']>
  writing(kept: DayBasis['writing']): Promise<DayBasis['writing']>
}

const nothingYet: DayBasis = { cards: 0, grammar: null, hoeren: null, lesen: null, lid: null, readingBatch: null, shadowing: false, speaking: null, writing: null }

const MINUTE = 60_000

/** The page names a time by its minute: the one at which the cards are certainly there. */
const nextMinute = (at: 'now' | Date | null) => (at instanceof Date ? new Date(Math.ceil(at.getTime() / MINUTE) * MINUTE).toISOString() : at)

/** The page Today (#136). */
export class TodayService {
  constructor(
    private readonly profiles: PayloadExamProfiles,
    private readonly source: DaySource,
    /** Whether the site sends email: without, there is no weekly email to switch on. */
    private readonly sendsEmail = false,
  ) {}

  async today(now: Date): Promise<TodayView> {
    const day = siteDay(now)
    const { mockSkipped, planned, practised: kept, weeklyEmail, ...profile } = await this.planOf(day)
    const { basis, held, shortDay, shown, ticked } = planned
    const usual = profile.minutesPerDay ?? DEFAULT_MINUTES_PER_DAY
    const entries = planDay({ basis, day, held, minutes: usual, shortDay, shown })
    const nowShown = shownKinds(day, basis, shown, entries)
    if (!isDeepStrictEqual(nowShown, shown)) await this.profiles.keepShown(day, nowShown)
    // The minutes practised, for the weekly email (#161): those of what is ticked off.
    const practised = entries.filter(({ kind }) => ticked.includes(kind)).reduce((sum, { minutes }) => sum + minutes, 0)
    if ((kept[day] ?? 0) !== practised) await this.profiles.keepPractised(day, practised)
    return {
      basis,
      day,
      daysLeft: profile.examDate === null ? null : daysLeft(profile.examDate, now),
      entries: entries.map((entry) => ({ ...entry, ticked: ticked.includes(entry.kind) })),
      leftOut: leftOut(basis, entries),
      minutes: shortDay ? Math.floor(usual / 2) : usual,
      mock: isMockSuggested({ examDate: profile.examDate, lastMock: await this.source.lastMock(), skipped: mockSkipped, today: day }),
      nextCards: basis.cards > 0 ? nextMinute(await this.source.nextCards(now, day)) : null,
      profile,
      shortDay,
      weeklyEmail: this.sendsEmail ? weeklyEmail : null,
    }
  }

  /** The profile with the plan of this day, begun or brought up to date. */
  private async planOf(day: Day): Promise<StoredExamProfile & { planned: StoredPlan }> {
    let stored = await this.profiles.find()
    const before = stored?.planned?.day === day ? stored.planned : null
    // A day that began before there was something new to do has no field for it.
    const basis = await this.basisOf(day, { ...nothingYet, ...before?.basis }, before?.ticked ?? [])
    if (!before || !isDeepStrictEqual(basis, before.basis)) {
      await (before ? this.profiles.changeBasis(day, basis) : this.profiles.beginDay(day, basis))
      stored = await this.profiles.find()
    }
    if (!stored?.planned) throw new Error('The plan of the day was not kept')
    return { ...stored, planned: stored.planned }
  }

  /** What was ticked stays as it was; the rest is asked for what is still there. Cards are only counted while there are none. */
  private async basisOf(day: Day, kept: DayBasis, ticked: readonly PlanKind[]): Promise<DayBasis> {
    const done = (kind: PlanKind) => ticked.includes(kind)
    const { source } = this
    const [cards, grammar, lesen, readingBatch, shadowing, speaking, writing, hoeren, lid, gaps] = await Promise.all([
      kept.cards > 0 ? kept.cards : source.cards(day),
      done('grammar') ? kept.grammar : source.grammar(kept.grammar),
      done('lesen') ? kept.lesen : source.lesen(kept.lesen),
      done('reading') ? kept.readingBatch : source.readingBatch(kept.readingBatch),
      done('shadowing') ? kept.shadowing : source.shadowing(),
      done('speaking') ? kept.speaking : source.speaking(day, kept.speaking),
      // A day that began before there were letters has none (#140).
      done('writing') ? (kept.writing ?? null) : source.writing(kept.writing ?? null),
      // And none for listening (#146).
      done('hoeren') ? (kept.hoeren ?? null) : source.hoeren(kept.hoeren ?? null),
      // And none for "Leben in Deutschland" (#152).
      done('lid') ? (kept.lid ?? null) : source.lid(day),
      // Taken when the day begins and kept, so that the plan does not move while one works (#161).
      kept.gaps ?? source.gaps(),
    ])
    return { cards, gaps, grammar, hoeren, lesen, lid, readingBatch, shadowing, speaking, writing }
  }

  saveProfile(profile: ExamProfileInput): Promise<void> {
    return this.profiles.saveProfile(profile)
  }

  /** Ticks an entry of that day off, or back. Of a day that is over nothing is kept any more. */
  async tick(day: unknown, kind: unknown, ticked: boolean): Promise<void> {
    if (isDay(day) && planKinds.includes(kind as PlanKind)) await this.profiles.tick(day, kind as PlanKind, ticked)
  }

  setWeeklyEmail(on: boolean, now: Date): Promise<void> {
    return this.profiles.setWeeklyEmail(on, now)
  }

  /** Skips today's suggested mock exam (#161); it comes again on its rhythm. */
  async skipMock(day: unknown): Promise<void> {
    if (isDay(day)) await this.profiles.skipMock(day)
  }

  async setShortDay(day: unknown, shortDay: boolean): Promise<void> {
    if (isDay(day)) await this.profiles.setShortDay(day, shortDay)
  }
}
