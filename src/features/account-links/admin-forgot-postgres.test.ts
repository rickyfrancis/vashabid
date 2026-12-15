// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, everyTable } from '@/features/account/test-support/accounts'
import { restApi } from '@/test/rest-api'
import { accountLinksApp, linkIn, NEW_PASSWORD, tokenIn, type AccountLinksApp } from './test-support/app'

const { tasks } = vi.hoisted(() => ({ tasks: [] as (() => Promise<void>)[] }))
vi.mock('next/server', async (original) => ({
  ...(await original<object>()),
  after: (task: () => Promise<void>) => void tasks.push(task),
}))

/** Payload's own "Forgot password" page for editors (`/admin/forgot`), which posts to the API (#107). */
describe.skipIf(!process.env.DATABASE_URL)('forgotten passwords in the admin area (real Postgres)', () => {
  let app: AccountLinksApp
  let api: ReturnType<typeof restApi>

  beforeAll(async () => {
    app = await accountLinksApp('forgot107')
    api = restApi(app.payload)
  }, 180_000)
  afterAll(() => app?.close(), 60_000)
  beforeEach(() => void tasks.splice(0))

  const forgot = (email: unknown) =>
    api.call('POST', 'users/forgot-password', null, { email }, { headers: { host: 'evil.example.org', 'x-forwarded-host': 'evil.example.org' } })

  test('send the same link as the site does, after the answer', async () => {
    const { email, id } = await createAccount(app.payload, 'Forgetful Editor', { role: 'editor', uiLocale: 'en' })

    expect((await forgot(email)).status).toBe(200)
    expect(app.mail.connections()).toBe(0)
    expect(tasks).toHaveLength(1)
    await tasks[0]()

    const [message] = await app.mail.to(email)
    expect(linkIn(message)).toMatch(/^https:\/\/www\.example\.com\/en\/reset-password\?token=/)
    const user = await app.payload.findByID({ collection: 'users', id, overrideAccess: true, showHiddenFields: true })
    expect(user.resetPasswordToken ?? null).toBeNull()
    expect(await app.service.resetPassword(tokenIn(message), NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
  })

  test('are answered alike, whether the address has an account or not', async () => {
    const { email } = await createAccount(app.payload, 'Quiet Editor', { role: 'editor' })

    const [known, unknown, none] = [await forgot(email), await forgot('nobody-here@example.com'), await forgot(undefined)]

    expect(unknown).toEqual(known)
    expect(none).toEqual(known)
  })

  test("cannot be reset with Payload's own token", async () => {
    const { id } = await createAccount(app.payload, 'Legacy Editor', { role: 'editor' })
    await app.payload.db.updateOne({
      collection: 'users',
      data: { resetPasswordExpiration: new Date(Date.now() + 60_000).toISOString(), resetPasswordToken: 'left-over' },
      id,
    })
    const before = await everyTable(app.payload)

    const answer = await api.call('POST', 'users/reset-password', null, { password: NEW_PASSWORD, token: 'left-over' })

    expect(answer.status).toBe(403)
    expect(await everyTable(app.payload)).toEqual(before)
  })

  test('are refused in so many words when the site sends no email, without naming the address in the log', async () => {
    const { email } = await createAccount(app.payload, 'Unmailed Editor', { role: 'editor' })
    const info = vi.spyOn(app.payload.logger, 'info')
    for (const name of Object.keys(process.env)) if (/^(SMTP_|EMAIL_FROM|SITE_URL)/.test(name)) vi.stubEnv(name, '')

    const answer = await forgot(email)
    vi.unstubAllEnvs()

    expect(answer.status).toBe(503)
    expect(answer.body.errors[0].message).toMatch(/sends no email/)
    expect(tasks).toEqual([])
    expect(info).not.toHaveBeenCalled()
  })
})
