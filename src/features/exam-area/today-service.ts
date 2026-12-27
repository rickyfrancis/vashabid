import 'server-only'

import { isDeepStrictEqual } from 'node:util'

import { daysLeft, siteDay, type Day } from './days'
import { DEFAULT_MINUTES_PER_DAY } from './minutes'
import { isMockSuggested } from './mock-rhythm'
import { leftOut, planDay, planKinds, shownKinds, type DayBasis, type PlanEntry, type PlanGaps, type PlanKind } from './plan'
import { isDay, type ExamProfileInput } from './profile-input'
import type { PayloadExamProfiles, StoredPlan } from './profile-repository'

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
  /**
   * The weekly email (#161): whether it is on, and whether the address it would go to is confirmed (without, it cannot be
   * switched on); null where the site sends no email.
   */
  weeklyEmail: null | { confirmed: boolean; on: boolean }
}

/** A plan as a page showed it, kept once the page is on the learner's screen (#221). */
export interface ShownPlan {
  basis: DayBasis
  /** What was stored of the day's plan when it was shown; null before the day had one. */
  before: null | Pick<StoredPlan, 'basis' | 'shown'>
  day: Day
  shown: PlanKind[]
}

/**
 * What there is to do now, from the parts of the site that know it. `kept` is what the day's plan has: it stays while
 * it is still there.
 */
export interface DaySource {
  /** All cards that come up until that day ends. */
  cards(day: Day): Promise<number>
  /** The tasks the learner has finished that day (#170), as the plan's entries lead to them. */
  finished(day: Day): Promise<PlanTarget[]>
  /** How far each exam area is from B1 (#161); nothing for an area without enough data. */
  gaps(): Promise<PlanGaps>
  grammar(kept: DayBasis['grammar']): Promise<DayBasis['grammar']>
  hoeren(kept: DayBasis['hoeren']): Promise<DayBasis['hoeren']>
  lesen(kept: DayBasis['lesen']): Promise<DayBasis['lesen']>
  /** The test "Leben in Deutschland" on that day (#152). */
  lid(day: Day): Promise<DayBasis['lid']>
  /** The day the latest mock exam was begun (#151), if any. */
  lastMock(): Promise<Day | null>
  /** Whether the account may use "Leben in Deutschland" (#213): without it the plan has none, ticked or not. */
  readonly takesLid: boolean
  /** When there are cards to review, until that day ends. */
  nextCards(now: Date, day: Day): Promise<'now' | Date | null>
  readingBatch(kept: DayBasis['readingBatch']): Promise<DayBasis['readingBatch']>
  shadowing(): Promise<boolean>
  speaking(day: Day, kept: DayBasis['speaking']): Promise<DayBasis['speaking']>
  writing(kept: DayBasis['writing']): Promise<DayBasis['writing']>
}

const nothingYet: DayBasis = { cards: 0, grammar: null, hoeren: null, lesen: null, lid: null, readingBatch: null, shadowing: false, speaking: null, writing: null }

const MINUTE = 60_000

/** The minutes practised, for the weekly email (#161): those of the entries ticked off. */
const minutesTicked = (entries: readonly PlanEntry[], ticked: readonly PlanKind[]) =>
  entries.filter(({ kind }) => ticked.includes(kind)).reduce((sum, { minutes }) => sum + minutes, 0)

/** The page names a time by its minute: the one at which the cards are certainly there. */
const nextMinute = (at: 'now' | Date | null) => (at instanceof Date ? new Date(Math.ceil(at.getTime() / MINUTE) * MINUTE).toISOString() : at)

/** The entry of the plan that leads to a task. */
export interface PlanTarget {
  href: string
  kind: PlanKind
}

/** What `TodayService.tickFinished` does, for whoever has only the learner's profile. */
export async function tickFinishedTask(profiles: PayloadExamProfiles, target: PlanTarget, now: Date): Promise<void> {
  const day = siteDay(now)
  const stored = await profiles.find()
  if (stored?.planned?.day !== day) return
  const { basis, held, shortDay, shown, ticked } = stored.planned
  const entries = planDay({ basis, day, held, minutes: stored.minutesPerDay ?? DEFAULT_MINUTES_PER_DAY, shortDay, shown })
  if (held.includes(target.kind) || !entries.some(({ href, kind }) => kind === target.kind && href === target.href)) return
  await profiles.tickUnlessHeld(day, target.kind)
  await keepTickedMinutes(profiles, day, entries, ticked)
}

/**
 * Keeps the minutes of what is ticked, as it is stored after writing: another result saved at the same time ticks too. It
 * looks once more after writing, so that whichever writes last has seen every tick.
 */
async function keepTickedMinutes(profiles: PayloadExamProfiles, day: Day, entries: readonly PlanEntry[], before: readonly PlanKind[]): Promise<void> {
  let kept = before
  for (;;) {
    const now = (await profiles.find())?.planned
    if (now?.day !== day || isDeepStrictEqual(now.ticked, kept)) return
    kept = now.ticked
    await profiles.keepPractised(day, minutesTicked(entries, kept))
  }
}

/** The page Today (#136). */
export class TodayService {
  constructor(
    private readonly profiles: PayloadExamProfiles,
    private readonly source: DaySource,
    /** Null where the site sends no email: then there is no weekly email to switch on. */
    private readonly email: null | { confirmed: boolean } = null,
  ) {}

  /**
   * The page as it is now. Writes nothing, so that it can be fetched ahead (#221): `toKeep` is what it shows that is not
   * stored yet, for `keep`; null when everything is.
   */
  async today(now: Date): Promise<TodayView & { toKeep: null | ShownPlan }> {
    const day = siteDay(now)
    const stored = await this.profiles.find()
    const { examDate = null, minutesPerDay = null, mockSkipped = null, practised: kept = {}, weeklyEmail = false } = stored ?? {}
    const profile = { examDate, minutesPerDay }
    const before = stored?.planned?.day === day ? stored.planned : null
    // A day that began before there was something new to do has no field for it. As it would come back from the database.
    const basis = JSON.parse(JSON.stringify(await this.basisOf(day, { ...nothingYet, ...before?.basis }, before?.ticked ?? []))) as DayBasis
    const usual = minutesPerDay ?? DEFAULT_MINUTES_PER_DAY
    const planned: StoredPlan = before ? { ...before, basis } : { basis, day, held: [], shortDay: false, shown: [], ticked: [] }
    const { held, shortDay, shown } = planned
    const entries = planDay({ basis, day, held, minutes: usual, shortDay, shown })
    const ticked = before ? before.ticked : await this.done(planned, entries)
    const nowShown = shownKinds(day, basis, shown, entries)
    const practised = minutesTicked(entries, ticked)
    const isKept = before !== null && isDeepStrictEqual(basis, before.basis) && isDeepStrictEqual(nowShown, shown) && (kept[day] ?? 0) === practised
    return {
      basis,
      day,
      daysLeft: examDate === null ? null : daysLeft(examDate, now),
      entries: entries.map((entry) => ({ ...entry, ticked: ticked.includes(entry.kind) })),
      leftOut: leftOut(basis, entries),
      minutes: shortDay ? Math.floor(usual / 2) : usual,
      mock: isMockSuggested({ examDate, lastMock: await this.source.lastMock(), skipped: mockSkipped, today: day }),
      nextCards: basis.cards > 0 ? nextMinute(await this.source.nextCards(now, day)) : null,
      profile,
      shortDay,
      toKeep: isKept ? null : { basis, before: before && { basis: before.basis, shown: before.shown }, day, shown: nowShown },
      weeklyEmail: this.weeklyEmailOf(weeklyEmail),
    }
  }

  /**
   * Stores a plan as `today` showed it. Safe to repeat and safe twice at once: what was stored since the page was rendered
   * stays. Shown on a later day than it was rendered, that day's plan begins instead. Resolves with whether the plan
   * that is stored then is the one given: if not, the page it was shown on is out of date.
   */
  async keep(plan: ShownPlan, now: Date): Promise<boolean> {
    const day = siteDay(now)
    if (plan.day !== day) {
      const { toKeep } = await this.today(now)
      if (toKeep) await this.keep(toKeep, now)
      return false
    }
    const { basis, before, shown } = plan
    if (!before) await this.profiles.beginDay(day, basis)
    else if (!isDeepStrictEqual(basis, before.basis)) await this.profiles.changeBasis(day, basis, before.basis)
    const stored = await this.profiles.find()
    if (stored?.planned?.day !== day || !isDeepStrictEqual(stored.planned.basis, basis)) return false
    // A plan that begins ticks what was finished that day before there was one (#170), under the same rule as later.
    if (!before) {
      const entries = planDay({ ...stored.planned, minutes: stored.minutesPerDay ?? DEFAULT_MINUTES_PER_DAY })
      for (const kind of await this.done(stored.planned, entries)) await this.profiles.tickUnlessHeld(day, kind)
    }
    if (!isDeepStrictEqual(shown, before?.shown ?? [])) await this.profiles.keepShown(day, shown, before?.shown ?? [])
    await this.keepDone(day)
    return isDeepStrictEqual((await this.profiles.find())?.planned?.shown, shown)
  }

  /** The entries of a plan that lead to something finished that day. */
  private async done({ day }: StoredPlan, entries: readonly PlanEntry[]): Promise<PlanKind[]> {
    const finished = await this.source.finished(day)
    return planKinds.filter((kind) => entries.some((entry) => entry.kind === kind && finished.some((target) => target.kind === kind && target.href === entry.href)))
  }

  /** Before something of today's plan is changed, the plan is there: the page may not have kept it yet (#221). */
  private async begun(day: unknown, now: Date): Promise<void> {
    if (day !== siteDay(now) || (await this.profiles.find())?.planned?.day === day) return
    const { toKeep } = await this.today(now)
    if (toKeep) await this.keep(toKeep, now)
  }

  /** What the settings need, without building or changing the plan of the day. */
  async settings(): Promise<Pick<TodayView, 'profile' | 'weeklyEmail'>> {
    const stored = await this.profiles.find()
    const { examDate = null, minutesPerDay = null } = stored ?? {}
    return { profile: { examDate, minutesPerDay }, weeklyEmail: this.weeklyEmailOf(stored?.weeklyEmail === true) }
  }

  private weeklyEmailOf(on: boolean): TodayView['weeklyEmail'] {
    return this.email && { confirmed: this.email.confirmed, on: this.email.confirmed && on }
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
      !source.takesLid ? null : done('lid') ? (kept.lid ?? null) : source.lid(day),
      // Taken when the day begins and kept, so that the plan does not move while one works (#161).
      kept.gaps ?? source.gaps(),
    ])
    return { cards, gaps, grammar, hoeren, lesen, lid, readingBatch, shadowing, speaking, writing }
  }

  /** New minutes per day change what today's ticks come to: kept at once, so that every week bar agrees (#184). */
  async saveProfile(profile: ExamProfileInput, now: Date = new Date()): Promise<void> {
    await this.profiles.saveProfile(profile)
    await this.keepDone(siteDay(now))
  }

  /** Ticks an entry of that day off, or back. Of a day that is over nothing is kept any more. */
  async tick(day: unknown, kind: unknown, ticked: boolean, now: Date = new Date()): Promise<void> {
    if (!isDay(day) || !planKinds.includes(kind as PlanKind)) return
    await this.begun(day, now)
    await this.profiles.tick(day, kind as PlanKind, ticked)
    // The minutes practised are kept at once for the day ticked, whatever day the page shows next (#161).
    await this.keepDone(day)
  }

  /** Keeps the minutes of what is ticked on a day, as its plan is now; nothing for a day that has no plan. */
  private async keepDone(day: Day): Promise<void> {
    const stored = await this.profiles.find()
    if (stored?.planned?.day !== day) return
    const { basis, held, shortDay, shown, ticked } = stored.planned
    const entries = planDay({ basis, day, held, minutes: stored.minutesPerDay ?? DEFAULT_MINUTES_PER_DAY, shortDay, shown })
    const practised = minutesTicked(entries, ticked)
    // A day with nothing ticked has no minutes to keep.
    if ((stored.practised[day] ?? 0) !== practised) await this.profiles.keepPractised(day, practised)
  }

  /**
   * Ticks the entry of today's plan that leads to a task when the task is finished (#170): only that entry, only today, and
   * not where the learner has ticked or unticked it by hand.
   */
  tickFinished(target: PlanTarget, now: Date): Promise<void> {
    return tickFinishedTask(this.profiles, target, now)
  }

  /** Only to a confirmed address: without one, it stays off (#161). */
  async setWeeklyEmail(on: boolean, now: Date): Promise<void> {
    if (on && !this.email?.confirmed) return
    await this.profiles.setWeeklyEmail(on, now)
  }

  /** Skips the mock exam suggested today (#161), the day as the server knows it; it comes again on its rhythm. */
  async skipMock(now: Date): Promise<void> {
    await this.profiles.skipMock(siteDay(now))
  }

  async setShortDay(day: unknown, shortDay: boolean, now: Date = new Date()): Promise<void> {
    if (!isDay(day)) return
    await this.begun(day, now)
    await this.profiles.setShortDay(day, shortDay)
  }
}
