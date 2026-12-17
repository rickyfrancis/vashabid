import 'server-only'

import { daysLeft, siteDay, type Day } from './days'
import { DEFAULT_MINUTES_PER_DAY } from './minutes'
import { planDay, planKinds, type DayBasis, type PlanEntry, type PlanKind } from './plan'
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
  /** The minutes today's plan may take. */
  minutes: number
  profile: ExamProfileInput
  shortDay: boolean
}

/** The page Today (#136). `basisNow` finds out what there is to do; it is asked once a day. */
export class TodayService {
  constructor(
    private readonly profiles: PayloadExamProfiles,
    private readonly basisNow: () => Promise<DayBasis>,
  ) {}

  async today(now: Date): Promise<TodayView> {
    const day = siteDay(now)
    let stored = await this.profiles.find()
    if (stored?.planned?.day !== day) {
      await this.profiles.beginDay(day, await this.basisNow())
      stored = await this.profiles.find()
    }
    if (!stored?.planned) throw new Error('The plan of the day was not kept')

    const { examDate, focus, minutesPerDay, planned } = stored
    const { basis, shortDay, ticked } = planned
    const usual = minutesPerDay ?? DEFAULT_MINUTES_PER_DAY
    return {
      basis,
      day,
      daysLeft: examDate === null ? null : daysLeft(examDate, now),
      entries: planDay({ basis, day, minutes: usual, shortDay }).map((entry) => ({ ...entry, ticked: ticked.includes(entry.kind) })),
      minutes: shortDay ? Math.floor(usual / 2) : usual,
      profile: { examDate, focus, minutesPerDay },
      shortDay,
    }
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
