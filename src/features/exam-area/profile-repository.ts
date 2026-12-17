import 'server-only'

import { sql } from '@payloadcms/db-postgres/drizzle'

import type { ActingLearner } from '@/features/learning/repository'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { dayOfStored, storedDay, type Day } from './days'
import type { DayBasis, PlanKind } from './plan'
import type { ExamProfileInput } from './profile-input'

export interface StoredExamProfile extends ExamProfileInput {
  /** The plan's day, what it was made from and what became of it; null before the first one. */
  planned: { basis: DayBasis; day: Day; shortDay: boolean; ticked: string[] } | null
}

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
    return {
      examDate: found.examDate ? dayOfStored(found.examDate) : null,
      focus: found.focus !== false,
      minutesPerDay: found.minutesPerDay ?? null,
      planned:
        found.plannedDay && found.plannedFrom
          ? {
              basis: found.plannedFrom as unknown as DayBasis,
              day: dayOfStored(found.plannedDay),
              shortDay: found.shortDay === true,
              ticked: Array.isArray(found.ticked) ? found.ticked.map(String) : [],
            }
          : null,
    }
  }

  async saveProfile({ examDate, focus, minutesPerDay }: ExamProfileInput): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "exam_date", "minutes_per_day", "focus", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, ${examDate && storedDay(examDate)}::timestamptz, ${minutesPerDay}, ${focus}, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "exam_date" = EXCLUDED."exam_date",
        "minutes_per_day" = EXCLUDED."minutes_per_day", "focus" = EXCLUDED."focus", "updated_at" = now()
    `)
  }

  /** Begins a day: yesterday's plan and ticks go. A day that has begun stays as it is. */
  async beginDay(day: Day, basis: DayBasis): Promise<void> {
    await this.execute(sql`
      INSERT INTO "exam_profiles" ("learner_id", "focus", "planned_day", "planned_from", "short_day", "ticked", "updated_at", "created_at")
      VALUES (${Number(this.learner.id)}, true, ${storedDay(day)}::timestamptz, ${JSON.stringify(basis)}::jsonb, false, '[]'::jsonb, now(), now())
      ON CONFLICT ("learner_id") DO UPDATE SET "planned_day" = EXCLUDED."planned_day", "planned_from" = EXCLUDED."planned_from",
        "short_day" = false, "ticked" = '[]'::jsonb, "updated_at" = now()
      WHERE "exam_profiles"."planned_day" IS DISTINCT FROM EXCLUDED."planned_day"
    `)
  }

  /** Replaces what the plan of a day is made from; its ticks stay. */
  async changeBasis(day: Day, basis: DayBasis): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "planned_from" = ${JSON.stringify(basis)}::jsonb, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }

  async tick(day: Day, kind: PlanKind, ticked: boolean): Promise<void> {
    const added = ticked ? sql` || to_jsonb(${kind}::text)` : sql``
    await this.execute(sql`
      UPDATE "exam_profiles" SET "ticked" = ("ticked" - ${kind}::text)${added}, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }

  async setShortDay(day: Day, shortDay: boolean): Promise<void> {
    await this.execute(sql`
      UPDATE "exam_profiles" SET "short_day" = ${shortDay}, "updated_at" = now()
      WHERE "learner_id" = ${Number(this.learner.id)} AND "planned_day" = ${storedDay(day)}::timestamptz
    `)
  }
}
