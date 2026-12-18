// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { createAccount, everyTable } from '@/features/account/test-support/accounts'
import type { EmailLimits as Limits } from './limits'
import type { AccountLinkService } from './service'
import { accountLinksApp, NEW_PASSWORD, tokenIn, type AccountLinksApp } from './test-support/app'

/** How many emails one address, one visitor and the whole site can cause (#107). */
// Each test makes accounts and sends emails, which takes longer than the default 5 s on a busy machine.
describe.skipIf(!process.env.DATABASE_URL)('the limits on emails (real Postgres)', { timeout: 60_000 }, () => {
  const HOUR = 60 * 60 * 1000
  let app: AccountLinksApp
  let payload: Payload
  let EmailLimits: typeof Limits
  let Service: typeof AccountLinkService
  let now: number
  let day = 0

  beforeAll(async () => {
    app = await accountLinksApp('limits107')
    payload = app.payload
    ;({ EmailLimits } = await import('./limits'))
    ;({ AccountLinkService: Service } = await import('./service'))
  }, 180_000)
  afterAll(() => app?.close(), 60_000)

  beforeEach(() => {
    // Every test on days of its own.
    day += 1
    now = Date.parse('2027-01-01T10:00:00Z') + day * 240 * HOUR
  })

  /** The service as a server that has just started, with the limits of these environment variables. */
  const started = (env: Record<string, string> = {}) => new Service(undefined, undefined, new EmailLimits(env, () => now))
  const learner = (name: string) => createAccount(payload, `${name} ${day}`, { addressConfirmed: true })
  const received = (email: string) => app.mail.emails.filter(({ to }) => to.includes(email)).length

  test('an address gets three an hour, whoever asks', async () => {
    const service = started()
    const [one, other] = [await learner('One'), await learner('Other')]

    for (let request = 1; request <= 5; request += 1) await service.requestPasswordReset(one.email, `visitor ${request}`)
    expect(received(one.email)).toBe(3)
    await service.requestPasswordReset(other.email, 'visitor 1')
    expect(received(other.email)).toBe(1)

    now += HOUR
    await service.requestPasswordReset(one.email, 'visitor 1')
    expect(received(one.email)).toBe(4)
  })

  test('a request over the limit leaves the last link working', async () => {
    const service = started()
    const { email } = await learner('Asking')
    for (let request = 1; request <= 4; request += 1) await service.requestPasswordReset(email, 'a visitor')

    const token = tokenIn((await app.mail.to(email, 3))[2])
    expect(await service.linkWorks('reset-password', token)).toBe(true)
  })

  test('a visitor causes ten an hour, for whatever addresses', async () => {
    const service = started()
    const learners = []
    for (let number = 1; number <= 12; number += 1) learners.push(await learner(`Number ${number}`))

    for (const { email } of learners) await service.requestPasswordReset(email, 'one visitor')
    expect(learners.map(({ email }) => received(email))).toEqual([...Array(10).fill(1), 0, 0])

    await service.requestPasswordReset(learners[11].email, 'another visitor')
    expect(received(learners[11].email)).toBe(1)
  })

  test('the site sends 90 a day, over a restart and with many at once', async () => {
    await payload.create({ collection: 'email-counts', data: { day: new Date(now).toISOString().slice(0, 10), sent: 87 }, overrideAccess: true })
    const learners = []
    for (let number = 1; number <= 6; number += 1) learners.push(await learner(`Busy ${number}`))

    await Promise.all(learners.map(({ email }, index) => started().requestPasswordReset(email, `visitor ${index}`)))
    expect(learners.reduce((sum, { email }) => sum + received(email), 0)).toBe(3)

    now += 24 * HOUR
    await started().requestPasswordReset(learners[0].email, 'a visitor')
    await started().requestPasswordReset(learners[1].email, 'a visitor')
    const { docs } = await payload.find({ collection: 'email-counts', overrideAccess: true, pagination: false })
    expect(docs.map(({ day, sent }) => ({ day, sent }))).toEqual([{ day: new Date(now).toISOString().slice(0, 10), sent: 2 }])
  })

  test('the notice of a new password is counted but never held back', async () => {
    const service = started({ EMAIL_LIMIT_PER_DAY: '1' })
    const { email } = await learner('Noticed')
    await service.requestPasswordReset(email, 'a visitor')
    const result = await service.resetPassword(tokenIn((await app.mail.to(email))[0]), NEW_PASSWORD)
    if (result.kind !== 'reset') throw new Error(result.kind)

    await service.sendPasswordChanged(result.account)

    expect(received(email)).toBe(2)
    const { docs } = await payload.find({ collection: 'email-counts', overrideAccess: true, pagination: false })
    expect(docs.map(({ sent }) => sent)).toEqual([2])
  })

  test('weekly emails have ten a day of their own, apart from the account emails, and leave the day of the account emails as it is (#161)', async () => {
    const limits = new EmailLimits({}, () => now)
    const today = new Date(now).toISOString().slice(0, 10)
    await payload.create({ collection: 'email-counts', data: { day: today, sent: 90 }, overrideAccess: true })
    const allowed = []
    for (let each = 0; each < 11; each += 1) allowed.push(await limits.allowWeekly(payload))
    expect(allowed).toEqual([...Array(10).fill(true), false])
    expect(await new EmailLimits({ EMAIL_LIMIT_WEEKLY_PER_DAY: '12' }, () => now).allowWeekly(payload)).toBe(true)
    const { docs } = await payload.find({ collection: 'email-counts', overrideAccess: true, pagination: false, sort: 'day' })
    expect(docs.map(({ day, sent }) => ({ day, sent }))).toEqual([{ day: today, sent: 90 }, { day: `${today}/weekly`, sent: 11 }])
    // The next day begins anew; the counts of the days before go.
    now += 24 * HOUR
    expect(await limits.allowWeekly(payload)).toBe(true)
    expect(await limits.allowEmail(payload, 'someone@example.com')).toBe(true)
    const after = await payload.find({ collection: 'email-counts', overrideAccess: true, pagination: false, sort: 'day' })
    const next = new Date(now).toISOString().slice(0, 10)
    expect(after.docs.map(({ day, sent }) => ({ day, sent }))).toEqual([{ day: next, sent: 1 }, { day: `${next}/weekly`, sent: 1 }])
  })

  test('the environment sets other numbers, 0 included', async () => {
    const { email } = await learner('Configured')
    const twice = async (env: Record<string, string>) => {
      const before = received(email)
      const service = started(env)
      for (let request = 1; request <= 3; request += 1) await service.requestPasswordReset(email, 'a visitor')
      now += 24 * HOUR
      return received(email) - before
    }

    expect(await twice({ EMAIL_LIMIT_PER_ADDRESS: '2' })).toBe(2)
    expect(await twice({ EMAIL_LIMIT_PER_VISITOR: '1' })).toBe(1)
    expect(await twice({ EMAIL_LIMIT_PER_DAY: '2' })).toBe(2)
    expect(await twice({ EMAIL_LIMIT_PER_DAY: '0' })).toBe(0)
    expect(await twice({ EMAIL_LIMIT_PER_DAY: 'many' })).toBe(3)
  })

  test('a request nobody gets an email for changes nothing', async () => {
    const before = await everyTable(payload)

    await started().requestPasswordReset('nobody-here@example.com', 'a visitor')

    expect(await everyTable(payload)).toEqual(before)
  })
})
