// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import type { EmailSettings } from '@/lib/email/settings'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PayloadExamProfiles } from '../profile-repository'
import type { SentEmail, WeeklyEmails } from './weekly-emails'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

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
  const monday = new Date('2026-06-08T09:00:00Z')
  const sunday = new Date('2026-06-14T20:00:00Z')
  const nextMonday = new Date('2026-06-15T09:00:00Z')
  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute(q: unknown): Promise<unknown> } }).drizzle.execute(query)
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
  beforeEach(async () => {
    sent = []
    made += 1
    learner = await createAccount(payload, `Weekly ${made}`, { addressConfirmed: true, features: ['exam'], uiLocale: 'en' })
  })

  test('is off by default', async () => {
    await profilesOf(learner).saveProfile({ examDate: null, focus: true, minutesPerDay: null })
    expect(await profilesOf(learner).weeklyEmail()).toBe(false)
    await senderOf().sendDue(monday)
    expect(toLearner()).toEqual([])
  })

  test('once a week: not again that week, nor after a restart, and again the next week', async () => {
    await profilesOf(learner).setWeeklyEmail(true)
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
    await profilesOf(learner).setWeeklyEmail(true)
    await Promise.all([senderOf().sendDue(monday), senderOf().sendDue(monday), senderOf().sendDue(monday)])
    expect(toLearner()).toHaveLength(1)
  })

  test('nothing without email settings, and then it goes once they are there', async () => {
    await profilesOf(learner).setWeeklyEmail(true)
    await senderOf(null).sendDue(monday)
    expect(toLearner()).toEqual([])
    await senderOf().sendDue(monday)
    expect(toLearner()).toHaveLength(1)
  })

  test('only to an account with the exam feature, active, with a confirmed address', async () => {
    const without = await createAccount(payload, `No exam ${made}`, { addressConfirmed: true, uiLocale: 'en' })
    const unconfirmed = await createAccount(payload, `Unconfirmed ${made}`, { features: ['exam'], uiLocale: 'en' })
    const suspended = await createAccount(payload, `Suspended ${made}`, { accountStatus: 'suspended', addressConfirmed: true, features: ['exam'], uiLocale: 'en' })
    for (const account of [without, unconfirmed, suspended]) await profilesOf(account).setWeeklyEmail(true)
    await senderOf().sendDue(monday)
    expect(sent.filter(({ to }) => [without, unconfirmed, suspended].some(({ email }) => email === to.address))).toEqual([])
  })

  test('says the week in counts and readiness, never what was written', async () => {
    await profilesOf(learner).setWeeklyEmail(true)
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
    expect(email.text).toContain('https://www.example.com/en/exam')
    expect(`${email.text}${email.html}`).not.toContain('geheimer Brief')
  })

  test('its link stops it without signing in; a wrong link changes nothing', async () => {
    await profilesOf(learner).setWeeklyEmail(true)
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
})
