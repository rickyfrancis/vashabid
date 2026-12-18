import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { positiveIntFromEnv, SlidingWindowRateLimiter } from '@/lib/rate-limit'
import type { SqlExecutor } from '@/lib/worter-import/conflict-lock'

const HOUR = 60 * 60 * 1000

/** Emails an hour to one address, whoever asks for them. `EMAIL_LIMIT_PER_ADDRESS` sets another number. */
const PER_ADDRESS = 3
/** Requests an hour from one visitor, for whatever addresses. `EMAIL_LIMIT_PER_VISITOR` sets another number. */
const PER_VISITOR = 10
/** Emails a UTC day from the whole site: the mail provider's free plan sends 100. `EMAIL_LIMIT_PER_DAY` sets another number. */
const PER_DAY = 90
/**
 * Weekly emails a UTC day (#161), counted apart: they never use up the day of the account emails, which a learner may
 * need to get back in. `EMAIL_LIMIT_WEEKLY_PER_DAY` sets another number; the rest waits for the next day.
 */
const WEEKLY_PER_DAY = 10

/**
 * How many emails one address, one visitor and the whole site can cause. The first two are counted in this process, as
 * the site's other limits are. The site's count is in the database: it has to survive a restart.
 */
export class EmailLimits {
  private readonly addresses: SlidingWindowRateLimiter
  private readonly visitors: SlidingWindowRateLimiter
  private readonly perDay: number
  private readonly weeklyPerDay: number

  constructor(
    env: Record<string, string | undefined> = process.env,
    private readonly now: () => number = Date.now,
  ) {
    const hourly = (setting: string | undefined, standard: number) =>
      new SlidingWindowRateLimiter({ limit: positiveIntFromEnv(setting, standard), windowMs: HOUR }, now)
    this.addresses = hourly(env.EMAIL_LIMIT_PER_ADDRESS, PER_ADDRESS)
    this.visitors = hourly(env.EMAIL_LIMIT_PER_VISITOR, PER_VISITOR)
    this.perDay = positiveIntFromEnv(env.EMAIL_LIMIT_PER_DAY, PER_DAY)
    this.weeklyPerDay = positiveIntFromEnv(env.EMAIL_LIMIT_WEEKLY_PER_DAY, WEEKLY_PER_DAY)
  }

  /** Counts a request of this visitor; false when they have made too many. */
  allowVisitor(visitor: string): boolean {
    return this.visitors.consume(visitor).allowed
  }

  /** Counts an email to this address; false when it, or the whole site, has had too many. */
  async allowEmail(payload: Payload, address: string): Promise<boolean> {
    return this.addresses.consume(address).allowed && this.count(payload, this.perDay)
  }

  /**
   * Counts a weekly email (#161) in its own budget of the day; false once it is spent. Not by address: the week it is
   * claimed for is its limit, and an address keeps its hour for the emails it asks for.
   */
  async allowWeekly(payload: Payload): Promise<boolean> {
    return this.count(payload, this.weeklyPerDay, 'weekly')
  }

  /** Counts an email that goes out whatever the limits say: the notice of a new password. */
  async countNotice(payload: Payload): Promise<void> {
    await this.count(payload, Number.MAX_SAFE_INTEGER)
  }

  /** One statement, so that emails sent at once are all counted and none goes over the limit. */
  private async count(payload: Payload, limit: number, budget?: 'weekly'): Promise<boolean> {
    const { drizzle } = payload.db as unknown as { drizzle: SqlExecutor }
    const day = new Date(this.now()).toISOString().slice(0, 10)
    // A budget of its own is a row of its own on the same day, such as 2026-06-08/weekly; it goes with the day.
    const key = budget ? `${day}/${budget}` : day
    const { rows } = await drizzle.execute(sql`
      INSERT INTO "email_counts" ("day", "sent") SELECT ${key}, 1 WHERE ${limit}::bigint > 0
      ON CONFLICT ("day") DO UPDATE SET "sent" = "email_counts"."sent" + 1, "updated_at" = now()
      WHERE "email_counts"."sent" < ${limit}::bigint
      RETURNING "sent"
    `)
    if (Number(rows[0]?.sent) === 1) await drizzle.execute(sql`DELETE FROM "email_counts" WHERE "day" < ${day}`)
    return rows.length > 0
  }
}
