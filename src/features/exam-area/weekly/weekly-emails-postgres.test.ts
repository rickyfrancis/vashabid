// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { createHmac } from 'node:crypto'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import type { EmailSettings } from '@/lib/email/settings'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PayloadExamProfiles } from '../profile-repository'
import type { SentEmail, WeeklyEmails } from './weekly-emails'

// The learners of earlier tests stay due on later days: a budget of the day for all of them.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', EMAIL_LIMIT_WEEKLY_PER_DAY: '500', SIGNUP_RATE_LIMIT: '1000' }))

/** The weekly email (#161) on a real Postgres: off by default, at most once a week per account, also after a restart. */
describe.skipIf(!process.env.DATABASE_URL)('the weekly email (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let sent: SentEmail[]
  let senderOf: (settings?: EmailSettings | null) => WeeklyEmails
  let profilesOf: (account: TestAccount) => PayloadExamProfiles
  let learner: TestAccount
  let made = 0
  const settings: EmailSettings = {
    from: { address: 'noreply@example.com', name: 'Vashabid' },
    siteUrl: 'https://www.example.com',
    smtp: { host: 'localhost', password: '', port: 1025, security: 'none', user: '' },
  }
  /** When the learner switched it on: the week before, so that the first email is due on Monday. */
  const weekBefore = new Date('2026-06-03T09:00:00Z')
  const monday = new Date('2026-06-08T09:00:00Z')
  const sunday = new Date('2026-06-14T20:00:00Z')
  const nextMonday = new Date('2026-06-15T09:00:00Z')
  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute(q: unknown): Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)
  /** The UTC day the limits count by: the real one, as they use the clock. */
  const countDay = () => new Date().toISOString().slice(0, 10)
  const counted = async (day: string) => Number((await run(sql`SELECT "sent" FROM "email_counts" WHERE "day" = ${day}`)).rows[0]?.sent ?? 0)
  const linkOf = (email: SentEmail) => new URL(/https:\/\/\S+weekly-email\S+/.exec(email.text)![0])
  /** What went to this learner. */
  const toLearner = () => sent.filter(({ to }) => to.address === learner.email)

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('weekly161'))
    const [{ WeeklyEmails: Sender }, { PayloadExamProfiles: Profiles }] = await Promise.all([import('./weekly-emails'), import('../profile-repository')])
    senderOf = (given = settings) => new Sender({ payload: async () => payload, secret: 'a-test-secret', send: async (email) => void sent.push(email), settings: () => given })
    profilesOf = (account) => new Profiles({ id: account.id }, async () => payload)
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(() => close?.())
  afterEach(async () => {
    vi.restoreAllMocks()
    await run(sql`DELETE FROM "email_counts"`)
  })
  beforeEach(async () => {
    sent = []
    made += 1
    learner = await createAccount(payload, `Weekly ${made}`, { addressConfirmed: true, exams: ['dtz-b1', 'lid'], features: [], uiLocale: 'en' })
  })

  test('is off by default', async () => {
    await profilesOf(learner).saveProfile({ examDate: null, minutesPerDay: null })
    expect(await profilesOf(learner).weeklyEmail()).toBe(false)
    await senderOf().sendDue(monday)
    expect(toLearner()).toEqual([])
  })

  test('once a week: not again that week, nor after a restart, and again the next week', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    expect(await profilesOf(learner).weeklyEmail()).toBe(true)
    await senderOf().sendDue(monday)
    expect(toLearner()).toHaveLength(1)
    await senderOf().sendDue(monday)
    // A new sender is a server that has started again.
    await senderOf().sendDue(sunday)
    expect(toLearner()).toHaveLength(1)
    await senderOf().sendDue(nextMonday)
    expect(toLearner()).toHaveLength(2)
  })

  test('two senders at once send it once', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await Promise.all([senderOf().sendDue(monday), senderOf().sendDue(monday), senderOf().sendDue(monday)])
    expect(toLearner()).toHaveLength(1)
  })

  test('nothing without email settings, and then it goes once they are there', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await senderOf(null).sendDue(monday)
    expect(toLearner()).toEqual([])
    await senderOf().sendDue(monday)
    expect(toLearner()).toHaveLength(1)
  })

  test('only to an account with the exam feature, active, with a confirmed address', async () => {
    const without = await createAccount(payload, `No exam ${made}`, { addressConfirmed: true, uiLocale: 'en' })
    const unconfirmed = await createAccount(payload, `Unconfirmed ${made}`, { exams: ['dtz-b1', 'lid'], features: [], uiLocale: 'en' })
    const suspended = await createAccount(payload, `Suspended ${made}`, { accountStatus: 'suspended', addressConfirmed: true, exams: ['dtz-b1', 'lid'], features: [], uiLocale: 'en' })
    for (const account of [without, unconfirmed, suspended]) await profilesOf(account).setWeeklyEmail(true, weekBefore)
    await senderOf().sendDue(monday)
    expect(sent.filter(({ to }) => [without, unconfirmed, suspended].some(({ email }) => email === to.address))).toEqual([])
  })

  test('says the week in counts and readiness, never what was written', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await run(sql`INSERT INTO "exam_tasks" ("id", "title", "part") VALUES (${9300 + made}, 'A task', 'schreiben')`)
    await run(sql`INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "handed_in_at", "updated_at", "created_at")
      VALUES (${learner.id}, ${9300 + made}, 1, 1, 'practice', 'waiting', '{}'::jsonb, 'Mein geheimer Brief an Frau Lorenz', 'r', '2026-06-05T10:00:00Z', now(), now())`)
    await run(sql`UPDATE "exam_profiles" SET "practised" = '{"2026-06-02": 30, "2026-06-07": 45, "2026-05-20": 99}'::jsonb WHERE "learner_id" = ${learner.id}`)
    await senderOf().sendDue(monday)
    const [email] = toLearner()
    expect(email.subject).toBe('Your week of exam practice')
    expect(email.text).toContain('75 minutes practised')
    expect(email.text).toContain('1 letter')
    expect(email.text).toContain('Writing (Schreiben): not enough data yet')
    expect(email.text).toContain('https://www.example.com/en/exams/dtz-b1')
    expect(`${email.text}${email.html}`).not.toContain('geheimer Brief')
  })

  test('says nothing of "Leben in Deutschland" to an account that may not use it (#213)', async () => {
    const only = await createAccount(payload, `Only DTZ ${made}`, { addressConfirmed: true, exams: ['dtz-b1'], uiLocale: 'en' })
    await profilesOf(only).setWeeklyEmail(true, weekBefore)
    await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "day", "started_at", "finished_at", "asked", "answers", "results", "updated_at", "created_at")
      VALUES (${only.id}, 'lid', 'lid', '2026-06-05T00:00:00.000Z', '2026-06-05T10:00:00.000Z', '2026-06-05T10:30:00.000Z', '[1]'::jsonb, '{"0": "a"}'::jsonb, '{"0": "a"}'::jsonb, now(), now())`)
    await senderOf().sendDue(monday)
    const [email] = sent.filter(({ to }) => to.address === only.email)
    expect(email.text).toContain('Writing (Schreiben)')
    expect(email.text).not.toMatch(/Leben in Deutschland|LiD/)
  })

  test('counts what is of the exam, and the tests "Leben in Deutschland" of theirs', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    const at = '2026-06-05T10:00:00Z'
    for (const [index, exam] of ['dtz-b1', 'lid'].entries()) {
      const task = 9400 + made * 10 + index
      await run(sql`INSERT INTO "exam_tasks" ("id", "title", "part", "exam") VALUES (${task}, 'A task', 'schreiben', ${exam})`)
      await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "task_id", "part", "day", "finished_at", "results") VALUES (${learner.id}, ${exam}, 'items', ${task}, 'lesen-1', ${at}, ${at}, '{}'::jsonb)`)
      await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "attempt_number", "day", "finished_at", "form_tasks", "results") VALUES (${learner.id}, ${exam}, 'mock', ${index + 1}, ${at}, ${at}, '[]'::jsonb, '{}'::jsonb)`)
      await run(sql`INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "handed_in_at", "updated_at", "created_at")
        VALUES (${learner.id}, ${task}, 1, 1, 'practice', 'waiting', '{}'::jsonb, 'Text', 'r', ${at}, now(), now())`)
      await run(sql`INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "round", "state", "handed_in_at", "updated_at", "created_at")
        VALUES (${learner.id}, ${task}, 1, 'waiting', ${at}, now(), now())`)
    }
    await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "day", "finished_at") VALUES (${learner.id}, 'lid', 'lid', ${at}, ${at})`)
    await run(sql`UPDATE "exam_attempts" SET "asked" = '[]'::jsonb, "answers" = '{}'::jsonb, "results" = '{}'::jsonb WHERE "learner_id" = ${learner.id} AND "kind" = 'lid'`)
    await senderOf().sendDue(monday)
    const [{ text }] = toLearner()
    expect(text).toContain('1 practice task, 1 mock exam, 1 letter, 1 spoken part, 1 test of Leben in Deutschland')
  })

  test('its link stops it without signing in; a wrong link changes nothing', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await senderOf().sendDue(monday)
    const link = new URL(/https:\/\/\S+weekly-email\S+/.exec(toLearner()[0].text)![0])
    expect(link.pathname).toBe('/en/weekly-email')
    const account = link.searchParams.get('account')
    const token = link.searchParams.get('token')
    expect(await senderOf().stop(account, `${token}x`)).toBe(false)
    expect(await senderOf().stop(String(Number(account) + 1), token)).toBe(false)
    expect(await profilesOf(learner).weeklyEmail()).toBe(true)
    expect(await senderOf().stop(account, token)).toBe(true)
    expect(await profilesOf(learner).weeklyEmail()).toBe(false)
    await senderOf().sendDue(nextMonday)
    expect(toLearner()).toHaveLength(1)
  })

  test('switched on in the middle of a week, it waits for the next week', async () => {
    await profilesOf(learner).setWeeklyEmail(true, new Date('2026-06-10T18:00:00Z'))
    await senderOf().sendDue(sunday)
    expect(toLearner()).toEqual([])
    await senderOf().sendDue(nextMonday)
    expect(toLearner()).toHaveLength(1)
    // Switching it on again while it is on changes nothing.
    await profilesOf(learner).setWeeklyEmail(true, nextMonday)
    await senderOf().sendDue(new Date('2026-06-22T09:00:00Z'))
    expect(toLearner()).toHaveLength(2)
  })

  test('has a budget of its own: it never uses up the day of the account emails, nor the hour of an address', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await run(sql`INSERT INTO "email_counts" ("day", "sent", "updated_at", "created_at") VALUES (${countDay()}, 90, now(), now())`)
    await senderOf().sendDue(monday)
    expect(toLearner()).toHaveLength(1)
    expect(await counted(countDay())).toBe(90)
    const { EmailLimits } = await import('@/features/account-links/limits')
    const { oncePerProcess } = await import('@/lib/rate-limit/once-per-process')
    const limits = oncePerProcess('account-emails', () => new EmailLimits())
    await run(sql`DELETE FROM "email_counts"`)
    for (let each = 0; each < 3; each += 1) expect(await limits.allowEmail(payload, learner.email)).toBe(true)
  })

  test('when its budget for the day is spent, the week is not lost: a later hour sends it; the log names no address', async () => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await run(sql`INSERT INTO "email_counts" ("day", "sent", "updated_at", "created_at") VALUES (${`${countDay()}/weekly`}, 500, now(), now())`)
    await senderOf().sendDue(monday)
    expect(toLearner()).toEqual([])
    expect(logged).toHaveBeenCalled()
    expect(JSON.stringify(logged.mock.calls)).not.toContain(learner.email)
    await run(sql`DELETE FROM "email_counts"`)
    await senderOf().sendDue(new Date('2026-06-08T10:00:00Z'))
    expect(toLearner()).toHaveLength(1)
  })

  test('its link changes nothing for a profile or an account that is gone: a dead link, no new row, no error', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await senderOf().sendDue(monday)
    const link = linkOf(toLearner()[0])
    const [account, token] = [link.searchParams.get('account'), link.searchParams.get('token')]
    await run(sql`DELETE FROM "exam_profiles" WHERE "learner_id" = ${learner.id}`)
    expect(await senderOf().stop(account, token)).toBe(false)
    expect((await run(sql`SELECT 1 FROM "exam_profiles" WHERE "learner_id" = ${learner.id}`)).rows).toEqual([])
    await payload.delete({ collection: 'users', id: learner.id, overrideAccess: true })
    expect(await senderOf().stop(account, token)).toBe(false)
  })

  test('its link is signed with a key of its own, not with the secret itself; it is meant to last', async () => {
    await profilesOf(learner).setWeeklyEmail(true, weekBefore)
    await senderOf().sendDue(monday)
    const account = linkOf(toLearner()[0]).searchParams.get('account')!
    const bare = createHmac('sha256', 'a-test-secret').update(`weekly-email:${account}`).digest('base64url')
    expect(await senderOf().stop(account, bare)).toBe(false)
    expect(await senderOf().stop(account, linkOf(toLearner()[0]).searchParams.get('token'))).toBe(true)
  })
})
