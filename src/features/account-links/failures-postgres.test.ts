// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD } from '@/features/account/test-support/accounts'
import type { CatcherMood } from '@/test/mail-catcher'
import { accountLinksApp, NEW_PASSWORD, tokenIn, type AccountLinksApp } from './test-support/app'

/** What happens when an email can't be sent (#107): nothing a visitor sees, and nothing in the log that names anybody. */
describe.skipIf(!process.env.DATABASE_URL)('an email that cannot be sent (real Postgres)', () => {
  let app: AccountLinksApp
  let logged: unknown[]

  beforeAll(async () => {
    app = await accountLinksApp('failures107')
  }, 180_000)
  afterAll(() => app?.close(), 60_000)

  beforeEach(() => {
    logged = []
    const note = (...args: unknown[]) => void logged.push(...args)
    for (const level of ['debug', 'error', 'fatal', 'info', 'trace', 'warn'] as const) {
      vi.spyOn(app.payload.logger, level).mockImplementation(note)
    }
    for (const level of ['debug', 'error', 'info', 'log', 'warn'] as const) vi.spyOn(console, level).mockImplementation(note)
  })

  /** Everything that was logged, with what an error hides in fields of its own. */
  const log = () =>
    logged
      .map((entry) => JSON.stringify(entry, (_, value) => (value instanceof Error ? { ...value, cause: value.cause, message: value.message, stack: value.stack } : value)))
      .join('\n')

  test.each<[string, CatcherMood, string]>([
    ['refuses it', 'refuses', '550'],
    ['never answers', 'silent', 'ETIMEDOUT'],
  ])('because the mail server %s is logged without address, link and token', async (_, mood, reason) => {
    const [known, fresh] = [
      await createAccount(app.payload, `Known to ${mood}`, { addressConfirmed: true }),
      await createAccount(app.payload, `Fresh to ${mood}`),
    ]
    app.mail.setMood(mood)

    await Promise.all([
      app.service.requestPasswordReset(known.email, 'a visitor'),
      app.service.requestConfirmation(fresh.email, 'a visitor'),
      app.service.sendPasswordChanged({ email: known.email, uiLocale: 'en' }),
    ])
    app.mail.setMood('accepts')

    expect(logged.length).toBeGreaterThanOrEqual(3)
    expect(log()).toContain(reason)
    expect(log()).not.toMatch(/@example\.com|known|token|https?:/i)
  }, 60_000)

  test('because the database fails is logged without address and token', async () => {
    const { email } = await createAccount(app.payload, 'Unlucky Learner', { addressConfirmed: true })
    const failure = Object.assign(new Error(`Failed query: select … params: ${email}`), { cause: { code: '57P01', detail: email } })
    vi.spyOn(app.payload, 'find').mockRejectedValueOnce(failure)

    await app.service.requestPasswordReset(email, 'a visitor')

    expect(log()).toContain('57P01')
    expect(log()).not.toContain('unlucky')
  })

  test('does not keep the next one from arriving, nor anything else from working', async () => {
    const { email } = await createAccount(app.payload, 'Patient Learner', { addressConfirmed: true })
    app.mail.setMood('refuses')
    await app.service.requestPasswordReset(email, 'a visitor')
    app.mail.setMood('accepts')

    expect((await app.payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token).toBeTruthy()
    await app.service.requestPasswordReset(email, 'a visitor')
    expect(await app.service.resetPassword(tokenIn((await app.mail.to(email))[0]), NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
  })

  test('is the only reason to log: one that is sent leaves no line', async () => {
    const { email } = await createAccount(app.payload, 'Happy Learner', { addressConfirmed: true })

    await app.service.requestPasswordReset(email, 'a visitor')

    expect(logged).toEqual([])
  })
})
