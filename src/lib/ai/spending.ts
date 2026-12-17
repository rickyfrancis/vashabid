import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { inTransaction } from '@/lib/payload/transaction'
import { lockDocument, transactionOf, type SqlExecutor } from '@/lib/worter-import/conflict-lock'
import type { ProviderAnswer } from './provider'
import type { AiSettings } from './settings'
import type { AiAccount, Purpose } from './types'

/** How long a reservation counts. Longer than any request runs: one that is older was lost, as in a crash. */
const RESERVED_FOR = 5 * 60_000

interface Planned {
  account: AiAccount
  maxCostUsd: number
  model: string
  provider: string
  purpose: Purpose
}

/** The rows of one request: the account's usage, and the installation's spending, which says nothing of the account. */
interface Reservation {
  spending: number | string
  usage: number | string
}

/**
 * What the AI has cost an account today and the installation this month, and the limits on both.
 *
 * The highest possible cost of a request is reserved before it is sent and replaced with the real one afterwards.
 * Reservations are made one after the other, over all servers, so requests sent at once can't exceed a limit together.
 */
export class Spending {
  constructor(
    private readonly limits: AiSettings['limits'],
    private readonly now: () => number,
  ) {}

  async reserve(payload: Payload, { account, maxCostUsd, model, provider, purpose }: Planned): Promise<'account-limit' | 'site-limit' | Reservation> {
    const now = this.now()
    const day = new Date(now).toISOString().slice(0, 10)
    const month = day.slice(0, 7)

    return inTransaction(payload, async (req) => {
      const database = (await transactionOf(payload, req))!
      const fits = async (limit: number, costs: ReturnType<typeof sql>) => {
        const { rows } = await database.execute(
          sql`SELECT COALESCE(SUM("cost_usd"), 0) + ${maxCostUsd}::numeric <= ${limit}::numeric AS "fits" FROM ${costs}`,
        )
        return rows[0].fits === true
      }

      await lockDocument(database, 'ai-spending')
      const lost = new Date(now - RESERVED_FOR).toISOString()
      const today = sql`"ai_usage" WHERE "learner_id" = ${account.id} AND "day" = ${day} AND ("outcome" <> 'started' OR "created_at" > ${lost})`
      if (!(await fits(this.limits.dailyUsd, today))) return 'account-limit'
      const thisMonth = sql`"ai_spending" WHERE "month" = ${month} AND ("reserved_until" IS NULL OR "reserved_until" > ${new Date(now).toISOString()})`
      if (!(await fits(this.limits.monthlyUsd, thisMonth))) return 'site-limit'

      await database.execute(sql`DELETE FROM "ai_spending" WHERE "month" < ${month}`)
      const spending = await payload.create({
        collection: 'ai-spending',
        data: { costUsd: maxCostUsd, month, reservedUntil: new Date(now + RESERVED_FOR).toISOString() },
        overrideAccess: true,
        req,
      })
      const usage = await payload.create({
        collection: 'ai-usage',
        data: {
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          costUsd: maxCostUsd,
          createdAt: new Date(now).toISOString(),
          day,
          inputTokens: 0,
          learner: Number(account.id),
          model,
          outcome: 'started',
          outputTokens: 0,
          provider,
          purpose,
        },
        overrideAccess: true,
        req,
      })
      return { spending: spending.id, usage: usage.id }
    })
  }

  /** Replaces the reservation with what the request took. The account may be gone by now; its cost still counts. */
  async settle(
    payload: Payload,
    { spending, usage }: Reservation,
    { costUsd, outcome, tokens }: Pick<ProviderAnswer, 'costUsd' | 'tokens'> & { outcome: 'invalid-answer' | ProviderAnswer['outcome'] },
  ): Promise<void> {
    const { drizzle } = payload.db as unknown as { drizzle: SqlExecutor }
    await drizzle.execute(sql`
      WITH "spent" AS (UPDATE "ai_spending" SET "cost_usd" = ${costUsd}, "reserved_until" = NULL WHERE "id" = ${spending})
      UPDATE "ai_usage" SET "cost_usd" = ${costUsd}, "outcome" = ${outcome}, "updated_at" = now(), "input_tokens" = ${tokens.input},
        "output_tokens" = ${tokens.output}, "cache_read_tokens" = ${tokens.cacheRead}, "cache_write_tokens" = ${tokens.cacheWrite}
      WHERE "id" = ${usage}
    `)
  }
}
