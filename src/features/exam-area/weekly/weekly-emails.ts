import 'server-only'

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import { sql } from '@payloadcms/db-postgres/drizzle'
import { examPath } from '@/features/exams/paths'
import type { Payload } from 'payload'

import { EmailLimits } from '@/features/account-links/limits'
import { isLocale } from '@/features/i18n/types'
import { hasExam } from '@/features/account-features/features'
import { kindOf } from '@/lib/error-kind'
import { parseEmailSettings, type EmailSettings } from '@/lib/email/settings'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { oncePerProcess } from '@/lib/rate-limit/once-per-process'
import { PayloadExamAttempts } from '../attempts-repository'
import { dayNumber, siteDay, startOfSiteDay, type Day } from '../days'
import { isMockSuggested } from '../mock-rhythm'
import { PayloadExamProfiles } from '../profile-repository'
import { areasOf } from '../readiness/service'
import { weekOf, weeklyEmail, type WeekFacts } from './summary'

export interface SentEmail {
  headers: Record<string, string>
  html: string
  subject: string
  text: string
  to: { address: string; name: string }
}

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

const DAY = 86_400_000
const dayBefore = (day: Day, days: number): Day => new Date((dayNumber(day) - days) * DAY).toISOString().slice(0, 10)

/** A key of its own, from the secret: the secret itself signs nothing else here. */
const keyFrom = (secret: string) => createHash('sha256').update(`vashabid weekly email\n${secret}`).digest()

/**
 * The token of an account's link to stop the weekly email: whoever has the email may stop it, nobody else. It is meant to
 * last, as links to stop an email do: the same in every email, for as long as `PAYLOAD_SECRET` stays. All it can do is
 * switch the email off, which the learner can switch on again.
 */
const tokenOf = (account: number, secret: string) => createHmac('sha256', keyFrom(secret)).update(`weekly-email:${account}`).digest('base64url')

/**
 * The weekly email (#161). At most one a week per account: the week is claimed in the database before the email goes,
 * so neither a second server nor a restart sends it again; an email that fails is not sent again that week. It has a
 * budget of its own each day, apart from the account emails; once it is spent, the rest waits. Only to an
 * active account with the DTZ and a confirmed address, which switched it on; nothing without email settings.
 */
export class WeeklyEmails {
  private readonly payload: () => Promise<Payload>
  private readonly secret: string
  private readonly send: (email: SentEmail) => Promise<void>
  private readonly settings: () => EmailSettings | null

  constructor({
    payload = getPayloadClient,
    secret = process.env.PAYLOAD_SECRET ?? '',
    send,
    settings = () => parseEmailSettings(process.env),
  }: { payload?: () => Promise<Payload>; secret?: string; send?: (email: SentEmail) => Promise<void>; settings?: () => EmailSettings | null } = {}) {
    this.payload = payload
    this.secret = secret
    this.settings = settings
    this.send = send ?? (async (email) => void (await (await this.payload()).sendEmail(email)))
  }

  private async rows(query: unknown): Promise<Record<string, unknown>[]> {
    return (await ((await this.payload()).db as unknown as { drizzle: Executor }).drizzle.execute(query)).rows
  }

  /** Sends this week's email to every account that is due. A failure goes to the log as its kind: it would name the address. */
  async sendDue(now: Date): Promise<void> {
    const settings = this.settings()
    if (!settings || this.secret === '') return
    const today = siteDay(now)
    const week = weekOf(today)
    const due = await this.rows(sql`
      SELECT u."id", u."email", u."ui_locale", p."weekly_email_week" AS "before" FROM "exam_profiles" p JOIN "users" u ON u."id" = p."learner_id"
      WHERE p."weekly_email" = true AND p."weekly_email_week" IS DISTINCT FROM ${week} AND u."account_status" = 'active' AND u."address_confirmed" = true
        AND EXISTS (SELECT 1 FROM "users_exams" e WHERE e."parent_id" = u."id" AND e."value" = 'dtz-b1')
      ORDER BY u."id"`)
    for (const row of due) {
      const account = Number(row.id)
      try {
        const [claimed] = await this.rows(sql`
          UPDATE "exam_profiles" SET "weekly_email_week" = ${week}, "updated_at" = now()
          WHERE "learner_id" = ${account} AND "weekly_email" = true AND "weekly_email_week" IS DISTINCT FROM ${week}
          RETURNING "learner_id"`)
        if (!claimed) continue
        if (!(await oncePerProcess('account-emails', () => new EmailLimits()).allowWeekly(await this.payload()))) {
          // The budget of the day is spent: the week goes back, and a later hour, or the next day, sends it.
          await this.rows(sql`UPDATE "exam_profiles" SET "weekly_email_week" = ${row.before ?? null} WHERE "learner_id" = ${account} AND "weekly_email_week" = ${week}`)
          console.warn('The weekly emails wait for a later hour: their budget for the day is spent.')
          return
        }
        const address = String(row.email)
        const locale = typeof row.ui_locale === 'string' && isLocale(row.ui_locale) ? row.ui_locale : 'en'
        const links = {
          exam: `${settings.siteUrl}/${locale}${examPath('dtz-b1')}`,
          unsubscribe: `${settings.siteUrl}/${locale}/weekly-email?account=${account}&token=${tokenOf(account, this.secret)}`,
        }
        await this.send({
          ...weeklyEmail(locale, await this.factsOf(account, now), links),
          headers: { 'Auto-Submitted': 'auto-generated', 'List-Unsubscribe': `<${links.unsubscribe}>` },
          // As an object, so that nothing in it is read as a second address.
          to: { address, name: '' },
        })
      } catch (error) {
        console.error(`A weekly email could not be sent (${kindOf(error)}).`)
      }
    }
  }

  /**
   * Switches the weekly email off with the link from an email; false for a link that is not one, and for an account or a
   * profile that is gone. It only changes a profile there is: it never makes one.
   */
  async stop(account: unknown, token: unknown): Promise<boolean> {
    const id = typeof account === 'string' && /^\d{1,9}$/.test(account) ? Number(account) : null
    if (id === null || typeof token !== 'string' || this.secret === '') return false
    const [given, right] = [Buffer.from(token), Buffer.from(tokenOf(id, this.secret))]
    if (given.length !== right.length || !timingSafeEqual(given, right)) return false
    try {
      const changed = await this.rows(sql`UPDATE "exam_profiles" SET "weekly_email" = false, "updated_at" = now() WHERE "learner_id" = ${id} RETURNING "learner_id"`)
      return changed.length > 0
    } catch (error) {
      console.error(`The weekly email could not be stopped (${kindOf(error)}).`)
      return false
    }
  }

  /** The week before the day of the email, in counts and readiness. */
  private async factsOf(account: number, now: Date): Promise<WeekFacts> {
    const learner = { id: account }
    const user = await (await this.payload()).findByID({ collection: 'users', depth: 0, id: account, overrideAccess: true, select: { accountStatus: true, exams: true } })
    const today = siteDay(now)
    const [from, to] = [startOfSiteDay(dayBefore(today, 7)).toISOString(), startOfSiteDay(today).toISOString()]
    const within = (column: string) => sql`${sql.identifier(column)} >= ${from}::timestamptz AND ${sql.identifier(column)} < ${to}::timestamptz`
    const own = sql`"learner_id" = ${account}`
    // Letters and spoken parts name their exam by their task; one whose task is gone counts.
    const ofDtz = (table: string) => sql`NOT EXISTS (SELECT 1 FROM "exam_tasks" x WHERE x."id" = ${sql.identifier(table)}."task_id" AND x."exam" <> 'dtz-b1')`
    const profiles = new PayloadExamProfiles(learner, this.payload)
    const [[counts], areas, practised, profile, lastMock] = await Promise.all([
      this.rows(sql`SELECT
        (SELECT count(*) FROM "exam_attempts" WHERE ${own} AND "exam" = 'dtz-b1' AND "kind" = 'items' AND ${within('finished_at')})::int AS "practice",
        (SELECT count(*) FROM "exam_attempts" WHERE ${own} AND "exam" = 'dtz-b1' AND "kind" = 'mock' AND ${within('finished_at')})::int AS "mocks",
        (SELECT count(*) FROM "exam_attempts" WHERE ${own} AND "exam" = 'lid' AND "kind" = 'lid' AND ${within('finished_at')})::int AS "lid_tests",
        -- A sheet hands its letter in with it, also one that was never written (#260). One with a person's points was.
        (SELECT count(*) FROM "exam_submissions" WHERE ${own} AND ${ofDtz('exam_submissions')} AND ${within('handed_in_at')}
          AND ("sheet_id" IS NULL OR btrim("text", E' \n\r\t') <> '' OR "person_points" IS NOT NULL))::int AS "letters",
        (SELECT count(*) FROM "exam_speaking_answers" WHERE ${own} AND ${ofDtz('exam_speaking_answers')} AND ${within('handed_in_at')})::int AS "spoken",
        (SELECT count(*) FROM "review_logs" WHERE ${own} AND ${within('reviewed_at')})::int AS "reviews"`),
      areasOf(user, now, this.payload),
      profiles.practised(),
      profiles.find(),
      new PayloadExamAttempts(learner, this.payload).latestMockDay(),
    ])
    const week = Array.from({ length: 7 }, (_, index) => dayBefore(today, index + 1))
    const nextMock =
      Array.from({ length: 15 }, (_, index) => dayBefore(today, -index)).find((day) =>
        isMockSuggested({ examDate: profile?.examDate ?? null, lastMock, skipped: profile?.mockSkipped ?? null, today: day }),
      ) ?? null
    return {
      areas,
      done: {
        letters: Number(counts.letters),
        lidTests: hasExam(user, 'lid') ? Number(counts.lid_tests) : 0,
        mocks: Number(counts.mocks),
        practice: Number(counts.practice),
        reviews: Number(counts.reviews),
        spoken: Number(counts.spoken),
      },
      minutes: week.reduce((sum, day) => sum + (practised[day] ?? 0), 0),
      nextMock,
    }
  }
}

/** One sender for the process. */
export const weeklyEmails = () => oncePerProcess('weekly-emails', () => new WeeklyEmails())

/** Looks for weekly emails that are due now and every hour, as long as the server runs. */
export function sendWeeklyEmailsEveryHour(): void {
  const run = () => void weeklyEmails().sendDue(new Date()).catch((error: unknown) => console.error(`Could not send the weekly emails (${kindOf(error)}).`))
  run()
  const timer = setInterval(run, 60 * 60 * 1000)
  // The server may stop while it waits.
  timer.unref?.()
}
