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
 * How many emails one address, one visitor and the whole site can cause. The first two are counted in this process, as
 * the site's other limits are. The site's count is in the database: it has to survive a restart.
 */
export class EmailLimits {
  private readonly addresses: SlidingWindowRateLimiter
  private readonly visitors: SlidingWindowRateLimiter
  private readonly perDay: number

  constructor(
    env: Record<string, string | undefined> = process.env,
    private readonly now: () => number = Date.now,
  ) {
    const hourly = (setting: string | undefined, standard: number) =>
      new SlidingWindowRateLimiter({ limit: positiveIntFromEnv(setting, standard), windowMs: HOUR }, now)
    this.addresses = hourly(env.EMAIL_LIMIT_PER_ADDRESS, PER_ADDRESS)
    this.visitors = hourly(env.EMAIL_LIMIT_PER_VISITOR, PER_VISITOR)
    this.perDay = positiveIntFromEnv(env.EMAIL_LIMIT_PER_DAY, PER_DAY)
  }

  /** Counts a request of this visitor; false when they have made too many. */
  allowVisitor(visitor: string): boolean {
    return this.visitors.consume(visitor).allowed
  }

  /** Counts an email to this address; false when it, or the whole site, has had too many. */
  async allowEmail(payload: Payload, address: string): Promise<boolean> {
    return this.addresses.consume(address).allowed && this.count(payload, this.perDay)
  }

  /** Counts an email that goes out whatever the limits say: the notice of a new password. */
  async countNotice(payload: Payload): Promise<void> {
    await this.count(payload, Number.MAX_SAFE_INTEGER)
  }

  /** One statement, so that emails sent at once are all counted and none goes over the limit. */
  private async count(payload: Payload, limit: number): Promise<boolean> {
    const { drizzle } = payload.db as unknown as { drizzle: SqlExecutor }
    const day = new Date(this.now()).toISOString().slice(0, 10)
    const { rows } = await drizzle.execute(sql`
      INSERT INTO "email_counts" ("day", "sent") SELECT ${day}, 1 WHERE ${limit}::bigint > 0
      ON CONFLICT ("day") DO UPDATE SET "sent" = "email_counts"."sent" + 1, "updated_at" = now()
      WHERE "email_counts"."sent" < ${limit}::bigint
      RETURNING "sent"
    `)
    if (Number(rows[0]?.sent) === 1) await drizzle.execute(sql`DELETE FROM "email_counts" WHERE "day" < ${day}`)
    return rows.length > 0
  }
}
