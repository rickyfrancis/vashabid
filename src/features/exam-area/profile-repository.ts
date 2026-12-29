import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import { isFederalState, type FederalState } from '@/features/exam/lid'
import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { dayOfStored, siteDay, storedDay, type Day } from './days'
import { planKinds, type DayBasis, type PlanKind } from './plan'
import type { ExamProfileInput } from './profile-input'
import type { SheetLook } from './sheets/looks'
import type { SheetHeader } from './sheets/types'
import { weekOf } from './weekly/summary'

/** A plan's day, what it was made from and what became of it. */
export interface StoredPlan {
  basis: DayBasis
  day: Day
  /** What was ticked that day, also if the tick was taken back. */
  held: PlanKind[]
  shortDay: boolean
  /** What it has shown, in the order in which it came. */
  shown: PlanKind[]
  ticked: PlanKind[]
}

/** The test "Leben in Deutschland" (#152): its date and the learner's federal state; null where not set. */
export interface LidSettings {
  date: Day | null
  state: FederalState | null
}

export interface StoredExamProfile extends ExamProfileInput {
  /** The day the learner last skipped a suggested mock exam (#161). */
  mockSkipped: Day | null
  /** The minutes ticked off, by day (#161). */
  practised: Record<Day, number>
  /** Whether the weekly email (#161) is on. */
  weeklyEmail: boolean
  /** Null before the first plan. */
  planned: null | StoredPlan
}

/** How many days of minutes practised are kept. */
const PRACTISED_DAYS = 14

interface DrizzleExecutor {
  execute(query: unknown): Promise<{ rows?: unknown[] }>
}

/**
 * The exam profile of one signed-in learner. Learners can't write it through the API, so the server does. Each write is
 * one statement, so two taps or two tabs at once never undo each other.
 */
export class PayloadExamProfiles {
  constructor(
    private readonly learner: ActingLearner,
    private readonly payload = getPayloadClient,
  ) {}

  private async execute(query: unknown): Promise<void> {
    await ((await this.payload()).db as unknown as { drizzle: DrizzleExecutor }).drizzle.execute(query)
  }

  async find(): Promise<null | StoredExamProfile> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { learner: { equals: this.learner.id } },
    })
    const found = docs[0]
    if (!found) return null
    const ticks = (found.ticked ?? {}) as Partial<Record<PlanKind, boolean>>
    return {
      examDate: found.examDate ? dayOfStored(found.examDate) : null,
      minutesPerDay: found.minutesPerDay ?? null,
      mockSkipped: found.mockSkipped ? dayOfStored(found.mockSkipped) : null,
      weeklyEmail: found.weeklyEmail === true,
      practised: found.practised && typeof found.practised === 'object' && !Array.isArray(found.practised) ? (found.practised as Record<Day, number>) : {},
      planned:
        found.plannedDay && found.plannedFrom
          ? {
              basis: found.plannedFrom as unknown as DayBasis,
              day: dayOfStored(found.plannedDay),
              held: planKinds.filter((kind) => kind in ticks),
              shortDay: found.shortDay === true,
              shown: (found.shown ?? []) as PlanKind[],
              ticked: planKinds.filter((kind) => ticks[kind]),
            }
          : null,
    }
  }

  /** What goes on the head of the next answer sheet (#256), with the last town and the look chosen. */
  async findSheetSettings(): Promise<SheetHeader & { look: SheetLook }> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: { sheetBirthDate: true, sheetCentre: true, sheetFirstName: true, sheetLook: true, sheetName: true, sheetTown: true },
      where: { learner: { equals: this.learner.id } },
    })
    const found = docs[0]
    return {
      birthDate: found?.sheetBirthDate ? dayOfStored(found.sheetBirthDate) : '',
      centre: found?.sheetCentre ?? '',
      firstName: found?.sheetFirstName ?? '',
      look: found?.sheetLook ?? 'teal',
      surname: found?.sheetName ?? '',
      town: found?.sheetTown ?? '',
    }
  }

  /** Keeps the head of an answer sheet as typed; an emptied field is emptied, but the last town stays suggested. */
  async saveSheetDetails({ birthDate, centre, firstName, surname, town }: SheetHeader): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "sheet_name", "sheet_first_name", "sheet_birth_date", "sheet_centre", "sheet_town", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${surname || null}, ${firstName || null}, ${birthDate ? storedDay(birthDate) : null}::timestamptz, ${centre || null}, ${town || null}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "sheet_name" = EXCLUDED."sheet_name", "sheet_first_name" = EXCLUDED."sheet_first_name",
        "sheet_birth_date" = EXCLUDED."sheet_birth_date", "sheet_centre" = EXCLUDED."sheet_centre",
        "sheet_town" = COALESCE(EXCLUDED."sheet_town", "exam_profiles"."sheet_town"), "updated_at" = now()
    `)
  }

  async saveSheetLook(look: SheetLook): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "sheet_look", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${look}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "sheet_look" = EXCLUDED."sheet_look", "updated_at" = now()
    `)
  }

  /** Whether new words come from the exam word list (#145); off without a profile. */
  async findExamPath(): Promise<boolean> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: { examPath: true },
      where: { learner: { equals: this.learner.id } },
    })
    return docs[0]?.examPath === true
  }

  async findLid(): Promise<LidSettings> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: { lidDate: true, lidState: true },
      where: { learner: { equals: this.learner.id } },
    })
    const found = docs[0]
    return { date: found?.lidDate ? dayOfStored(found.lidDate) : null, state: isFederalState(found?.lidState) ? found.lidState : null }
  }

  async saveLid({ date, state }: LidSettings): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "lid_date", "lid_state", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${date && storedDay(date)}::timestamptz, ${state}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "lid_date" = EXCLUDED."lid_date", "lid_state" = EXCLUDED."lid_state", "updated_at" = now()
    `)
  }

  async setExamPath(on: boolean): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "exam_path", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${on}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "exam_path" = EXCLUDED."exam_path", "updated_at" = now()
    `)
  }

  async saveProfile({ examDate, minutesPerDay }: ExamProfileInput): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "exam_date", "minutes_per_day", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${examDate && storedDay(examDate)}::timestamptz, ${minutesPerDay}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "exam_date" = EXCLUDED."exam_date",
        "minutes_per_day" = EXCLUDED."minutes_per_day", "updated_at" = now()
    `)
  }

  /** Begins a day: yesterday's plan and ticks go. A day that has begun stays as it is. */
  async beginDay(day: Day, basis: DayBasis): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "planned_day", "planned_from", "shown", "short_day", "ticked", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${storedDay(day)}::timestamptz, ${JSON.stringify(basis)}::jsonb, '[]'::jsonb, false, '{}'::jsonb, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "planned_day" = EXCLUDED."planned_day", "planned_from" = EXCLUDED."planned_from",
        "shown" = EXCLUDED."shown", "short_day" = false, "ticked" = EXCLUDED."ticked", "updated_at" = now()
      WHERE "exam_profiles"."planned_day" IS DISTINCT FROM EXCLUDED."planned_day"
    `)
  }

  /** Replaces what the plan of a day is made from, if it is still `before`; its ticks stay. */
  async changeBasis(day: Day, basis: DayBasis, before: DayBasis): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "planned_from" = ${JSON.stringify(basis)}::jsonb, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
        AND "planned_from" = ${JSON.stringify(before)}::jsonb
    `)
  }

  /** Keeps what the plan of a day has shown, if what is kept is still `before`. */
  async keepShown(day: Day, kinds: readonly PlanKind[], before: readonly PlanKind[]): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "shown" = ${JSON.stringify(kinds)}::jsonb, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
        AND COALESCE("shown", '[]'::jsonb) = ${JSON.stringify(before)}::jsonb
    `)
  }

  /** A tick that is taken back stays as `false`, so that it can be set again. */
  async tick(day: Day, kind: PlanKind, ticked: boolean): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "ticked" = "ticked" || jsonb_build_object(${kind}::text, ${ticked}::boolean), "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }

  /**
   * Ticks an entry when a task is finished (#170), unless the learner has already ticked or unticked it that day by hand:
   * what is there stays, so that an untick holds for the day.    */
  async tickUnlessHeld(day: Day, kind: PlanKind): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "ticked" = jsonb_build_object(${kind}::text, true) || COALESCE("ticked", '{}'::jsonb), "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }

  /** The minutes of the entries ticked off, by day, of the last two weeks (#161). */
  async practised(): Promise<Record<Day, number>> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: { practised: true },
      where: { learner: { equals: this.learner.id } },
    })
    const kept = docs[0]?.practised
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? (kept as Record<Day, number>) : {}
  }

  /** Keeps the minutes ticked off on a day; days more than two weeks before it go. */
  async keepPractised(day: Day, minutes: number): Promise<void> {
    const since = new Date(Date.parse(storedDay(day)) - (PRACTISED_DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
    await this.execute(sql`
      UPDATE "exam_profiles" SET "practised" = (
        SELECT COALESCE(jsonb_object_agg("key", "value"), '{}'::jsonb)
        FROM jsonb_each(COALESCE("practised", '{}'::jsonb) || jsonb_build_object(${day}::text, ${minutes}::int)) WHERE "key" >= ${since}
      ), "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)}
    `)
  }

  /** Whether the learner gets the weekly email (#161); off without a profile. */
  async weeklyEmail(): Promise<boolean> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-profiles',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: { weeklyEmail: true },
      where: { learner: { equals: this.learner.id } },
    })
    return docs[0]?.weeklyEmail === true
  }

  /**
   * Switches the weekly email on or off. Switched on, the week it is now counts as sent: the first email comes when the
   * next week begins, with a whole week to tell. Switched on again while it is on, nothing changes.
   */
  async setWeeklyEmail(on: boolean, now: Date): Promise<void> {
    const week = on ? weekOf(siteDay(now)) : null
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "weekly_email", "weekly_email_week", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${on}, ${week}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "weekly_email" = EXCLUDED."weekly_email",
        "weekly_email_week" = CASE WHEN EXCLUDED."weekly_email" AND NOT "exam_profiles"."weekly_email" THEN EXCLUDED."weekly_email_week" ELSE "exam_profiles"."weekly_email_week" END,
        "updated_at" = now()
    `)
  }

  async skipMock(day: Day): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "mock_skipped", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${storedDay(day)}::timestamptz, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "mock_skipped" = EXCLUDED."mock_skipped", "updated_at" = now()
    `)
  }

  async setShortDay(day: Day, shortDay: boolean): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "short_day" = ${shortDay}, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }
}
