// @vitest-environment node
import type { Payload, Where } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, everyTable, PASSWORD } from '@/features/account/test-support/accounts'
import { restApi, type ApiAccount } from '@/test/rest-api'
import { AccountLinks } from './links'
import { accountLinksApp, linkIn, NEW_PASSWORD, tokenIn, type AccountLinksApp } from './test-support/app'

const { tasks } = vi.hoisted(() => ({ tasks: [] as (() => Promise<void>)[] }))
vi.mock('next/server', async (original) => ({
  ...(await original<object>()),
  after: (task: () => Promise<void>) => void tasks.push(task),
}))

const DAY = 24 * 60 * 60 * 1000

/** Accounts by invitation (#130), on a real Postgres and a mail server of the test's own. */
describe.skipIf(!process.env.DATABASE_URL)('an invitation (real Postgres)', () => {
  let app: AccountLinksApp
  let payload: Payload
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount

  beforeAll(async () => {
    process.env.API_RATE_LIMIT = '1000'
    app = await accountLinksApp('invite130')
    payload = app.payload
    api = restApi(payload)
    admin = await api.account('inviting-admin', 'admin')
  }, 180_000)
  afterAll(() => app?.close(), 60_000)
  beforeEach(() => {
    tasks.splice(0)
    app.mail.setMood('accepts')
    vi.stubEnv('SIGNUP', 'invitation')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  const read = (id: number) => payload.findByID({ collection: 'users', id, overrideAccess: true, showHiddenFields: true })
  const signsIn = async (email: string, password: string) =>
    (await api.call('POST', 'users/login', null, { email, password })).status === 200
  const send = (id: number, as: ApiAccount | null = admin) => api.call('POST', `users/${id}/invitation`, as)

  /** What the admin reads on the account. */
  const state = (id: number) => new AccountLinks(payload).invitationOf(id)

  /** The admin makes an account in the admin area, and the email goes out after the answer. */
  async function invite(name: string, data: Record<string, unknown> = {}) {
    const email = `${name}@example.com`
    const answer = await api.call('POST', 'users', admin, { displayName: name, email, role: 'learner', supportMode: 'en', uiLocale: 'en', ...data })
    expect(answer.status).toBe(201)
    await Promise.all(tasks.splice(0).map((task) => task()))
    return { email, id: Number(answer.body.doc.id) }
  }

  test.each([
    ['en', 'You are invited to Vashabid'],
    ['bn', 'ভাষাবিদে আপনাকে আমন্ত্রণ'],
  ] as const)('goes to the person in the language of their interface, and their password is their own (%s)', async (uiLocale, subject) => {
    const { email, id } = await invite(`invited-${uiLocale}`, { uiLocale })

    const [message] = await app.mail.to(email)
    expect(message.subject).toBe(subject)
    expect(linkIn(message)).toMatch(new RegExp(`^https://www\\.example\\.com/${uiLocale}/invitation\\?token=[\\w-]{43}$`))
    expect((await read(id)).addressConfirmed).toBe(false)

    expect(await app.service.acceptInvitation(tokenIn(message), NEW_PASSWORD)).toMatchObject({ kind: 'accepted' })
    expect((await read(id)).addressConfirmed).toBe(true)
    expect(await signsIn(email, NEW_PASSWORD)).toBe(true)
  })

  test('is sent after the answer, and only once the account is there', async () => {
    const before = app.mail.connections()
    const email = 'after-the-answer@example.com'
    await api.call('POST', 'users', admin, { email, role: 'learner', supportMode: 'en', uiLocale: 'en' })

    expect(app.mail.connections()).toBe(before)
    expect(tasks).toHaveLength(1)
  })

  test('is not sent for an account that could not be made', async () => {
    const { email } = await invite('twice')

    expect((await api.call('POST', 'users', admin, { email, role: 'learner', supportMode: 'en', uiLocale: 'en' })).status).toBe(400)
    await Promise.all(tasks.map((task) => task()))
    expect(await app.mail.to(email)).toHaveLength(1)
  })

  test('leaves no password anybody knows, also when the admin sends one', async () => {
    const { email, id } = await invite('no-password', { addressConfirmed: true, password: 'chosen-by-the-admin' })

    expect(await signsIn(email, 'chosen-by-the-admin')).toBe(false)
    expect((await read(id)).addressConfirmed).toBe(false)
  })

  test.each(['editor', 'admin'])('brings an %s in the same way', async (role) => {
    const { email, id } = await invite(`new-${role}`, { role })

    expect((await read(id)).addressConfirmed).toBe(false)
    await app.service.acceptInvitation(tokenIn((await app.mail.to(email))[0]), NEW_PASSWORD)
    expect(await read(id)).toMatchObject({ addressConfirmed: true, role })
  })

  test('works once', async () => {
    const { email } = await invite('once')
    const token = tokenIn((await app.mail.to(email))[0])
    expect(await app.service.linkWorks('invitation', token)).toBe(true)
    await app.service.acceptInvitation(token, NEW_PASSWORD)

    expect(await app.service.linkWorks('invitation', token)).toBe(false)
    expect(await app.service.acceptInvitation(token, 'a-third-long-password')).toEqual({ kind: 'dead-link' })
    expect(await signsIn(email, NEW_PASSWORD)).toBe(true)
  })

  test('works for 7 days', async () => {
    const { email } = await invite('seven-days')
    const token = tokenIn((await app.mail.to(email))[0])

    vi.useFakeTimers({ now: Date.now() + 7 * DAY - 60_000, toFake: ['Date'] })
    expect(await app.service.linkWorks('invitation', token)).toBe(true)
    vi.setSystemTime(Date.now() + 120_000)
    expect(await app.service.linkWorks('invitation', token)).toBe(false)
    expect(await app.service.acceptInvitation(token, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
  })

  test('keeps a short password out, and still works then', async () => {
    const { email } = await invite('short')
    const token = tokenIn((await app.mail.to(email))[0])

    expect(await app.service.acceptInvitation(token, 'short')).toEqual({ error: 'errorPasswordTooShort', kind: 'invalid' })
    expect(await app.service.acceptInvitation(token, NEW_PASSWORD)).toMatchObject({ kind: 'accepted' })
  })

  test('is not a link of another kind, nor is another kind an invitation', async () => {
    const { email } = await invite('other-kind')
    const invitation = tokenIn((await app.mail.to(email))[0])
    const other = await createAccount(payload, 'Forgetful Member', { addressConfirmed: true })
    await app.service.requestPasswordReset(other.email, 'a visitor')
    const reset = tokenIn((await app.mail.to(other.email))[0])

    expect(await app.service.resetPassword(invitation, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
    expect(await app.service.confirmAddress(invitation)).toEqual({ kind: 'dead-link' })
    expect(await app.service.acceptInvitation(reset, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
  })

  test('can be sent again by an admin, and the earlier link stops working', async () => {
    const { email, id } = await invite('again')
    const first = tokenIn((await app.mail.to(email))[0])

    const answer = await send(id)

    expect([answer.status, answer.body]).toEqual([200, { status: 'sent' }])
    const second = tokenIn((await app.mail.to(email, 2))[1])
    expect(await app.service.acceptInvitation(first, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
    expect(await app.service.acceptInvitation(second, NEW_PASSWORD)).toMatchObject({ kind: 'accepted' })
  })

  test('can be sent by nobody but an admin, and changes nothing then', async () => {
    const { id } = await invite('not-theirs')
    const others = [null, await api.account('inviting-learner', 'learner'), await api.account('inviting-editor', 'editor')]
    const before = await everyTable(payload)

    for (const as of others) expect((await send(id, as)).status).toBe(403)
    expect(await everyTable(payload)).toEqual(before)
  })

  test('is not for an account that has its own password already, a suspended one or none', async () => {
    const done = await createAccount(payload, 'Already In', { addressConfirmed: true })
    const suspended = await createAccount(payload, 'Suspended Guest', { accountStatus: 'suspended' })
    const before = app.mail.emails.length

    for (const id of [done.id, suspended.id, 999_999]) {
      expect([(await send(id)).status, (await send(id)).body.status]).toEqual([409, 'not-open'])
    }
    expect((await send('x' as never)).status).toBe(409)
    expect(app.mail.emails).toHaveLength(before)
    expect(await signsIn(done.email, PASSWORD)).toBe(true)
  })

  test('stops working with another address, and with a password an admin sets', async () => {
    const moved = await invite('moved')
    const set = await invite('set-by-admin')
    const tokens = [tokenIn((await app.mail.to(moved.email))[0]), tokenIn((await app.mail.to(set.email))[0])]

    await api.call('PATCH', `users/${moved.id}`, admin, { email: 'moved-away@example.com' })
    await api.call('PATCH', `users/${set.id}`, admin, { password: 'handed-over-in-person' })

    for (const token of tokens) expect(await app.service.acceptInvitation(token, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
    expect(await signsIn(set.email, 'handed-over-in-person')).toBe(true)
  })

  test('is "sent" only once the mail server has taken the email', async () => {
    const { body } = await api.call('POST', 'users', admin, { email: 'on-its-way@example.com', role: 'learner', supportMode: 'en', uiLocale: 'en' })
    const id = Number(body.doc.id)
    expect(await state(id)).toEqual({ kind: 'sending' })

    await tasks[0]()

    const sent = await state(id)
    expect(sent).toEqual({ kind: 'sent', until: expect.any(String) })
    expect(Math.round((Date.parse((sent as { until: string }).until) - Date.now()) / DAY)).toBe(7)
    vi.useFakeTimers({ now: Date.now() + 7 * DAY + 1000, toFake: ['Date'] })
    expect(await state(id)).toEqual({ kind: 'over' })
  })

  test('is not "sent" when the app stopped before the email went out', async () => {
    const { body } = await api.call('POST', 'users', admin, { email: 'cut-short@example.com', role: 'learner', supportMode: 'en', uiLocale: 'en' })

    vi.useFakeTimers({ now: Date.now() + 3 * 60_000, toFake: ['Date'] })
    expect(await state(Number(body.doc.id))).toEqual({ kind: 'interrupted' })
    vi.setSystemTime(Date.now() + 8 * DAY)
    expect(await state(Number(body.doc.id))).toEqual({ kind: 'interrupted' })
  })

  test('that the mail server refuses at once says so on the account, and its link does not work', async () => {
    app.mail.setMood('refuses')
    const { id } = await invite('refused-at-once')

    expect(await state(id)).toEqual({ kind: 'refused' })
    app.mail.setMood('accepts')
    expect((await send(id)).status).toBe(200)
    expect(await state(id)).toMatchObject({ kind: 'sent' })
  })

  test.each([
    ['their address is confirmed by hand', { addressConfirmed: true }],
    ['the account is suspended', { accountStatus: 'suspended' }],
  ])('ends when %s, for good', async (how, change) => {
    const { email, id } = await invite(`ended-${Object.keys(change)[0].toLowerCase()}`)
    const token = tokenIn((await app.mail.to(email))[0])

    // Saving something else, as the admin area does with the whole account, ends nothing.
    await api.call('PATCH', `users/${id}`, admin, { accountStatus: 'active', addressConfirmed: false, displayName: how })
    expect(await app.service.linkWorks('invitation', token)).toBe(true)
    expect((await api.call('PATCH', `users/${id}`, admin, change)).status).toBe(200)

    expect(await app.service.linkWorks('invitation', token)).toBe(false)
    await api.call('PATCH', `users/${id}`, admin, { accountStatus: 'active', addressConfirmed: false })
    expect(await app.service.acceptInvitation(token, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
  })

  test('that the mail server refuses is reported to the admin, and no link stays open', async () => {
    const { email, id } = await invite('refused')
    app.mail.setMood('refuses')

    const answer = await send(id)

    expect([answer.status, answer.body.status]).toEqual([502, 'failed'])
    expect(await state(id)).toEqual({ kind: 'refused' })
    const open: Where = { and: [{ user: { equals: id } }, { expiresAt: { greater_than: new Date().toISOString() } }] }
    expect((await payload.count({ collection: 'account-links', overrideAccess: true, where: open })).totalDocs).toBe(0)
    app.mail.setMood('accepts')
    expect((await send(id)).status).toBe(200)
    expect(await app.service.acceptInvitation(tokenIn((await app.mail.to(email, 2)).at(-1)!), NEW_PASSWORD)).toMatchObject({ kind: 'accepted' })
  })

  test('is not sent without email settings, and the admin is told', async () => {
    vi.stubEnv('SMTP_HOST', '')
    for (const name of ['SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM', 'EMAIL_FROM_NAME', 'SITE_URL']) vi.stubEnv(name, '')
    const { email, id } = await invite('no-email')

    expect([(await send(id)).status, (await send(id)).body.status]).toEqual([503, 'no-email'])
    expect(app.mail.emails.filter(({ to }) => to.includes(email))).toEqual([])
    // Their way in: an admin sets a password and hands it over.
    await api.call('PATCH', `users/${id}`, admin, { password: 'handed-over-in-person' })
    expect(await signsIn(email, 'handed-over-in-person')).toBe(true)
  })

  test('is nothing a site with open sign-up knows: an admin sets the password there', async () => {
    vi.stubEnv('SIGNUP', '')
    const { email, id } = await invite('open-site', { password: 'chosen-by-the-admin' })

    expect(await signsIn(email, 'chosen-by-the-admin')).toBe(true)
    expect((await send(id)).status).toBe(404)
    expect(app.mail.emails.filter(({ to }) => to.includes(email))).toEqual([])
  })
})
