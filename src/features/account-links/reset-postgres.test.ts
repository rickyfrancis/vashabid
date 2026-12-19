// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createAccount, everyTable, PASSWORD } from '@/features/account/test-support/accounts'
import { accountLinksApp, type AccountLinksApp, heldWrite, linkIn, NEW_PASSWORD, tokenIn } from './test-support/app'

/** Setting a new password with a link from an email (#107), on a real Postgres and a mail server of the test's own. */
describe.skipIf(!process.env.DATABASE_URL)('a new password by email (real Postgres)', () => {
  let app: AccountLinksApp
  let payload: Payload

  beforeAll(async () => {
    app = await accountLinksApp('reset107')
    payload = app.payload
  }, 180_000)
  afterAll(() => app?.close(), 60_000)

  const confirmed = (name: string, options = {}) => createAccount(payload, name, { addressConfirmed: true, ...options })
  const logsIn = (email: string, password: string) =>
    payload.login({ collection: 'users', data: { email, password } }).then(() => true, () => false)

  /** Asks for a link and returns its token. */
  async function tokenFor(email: string) {
    await app.service.requestPasswordReset(email, 'a visitor')
    return tokenIn((await app.mail.to(email)).at(-1)!)
  }

  test.each([
    ['en', 'Set a new password for Vashabid'],
    ['bn', 'ভাষাবিদের জন্য নতুন পাসওয়ার্ড দিন'],
  ] as const)('is set with the link in the email, in the language of the account (%s)', async (uiLocale, subject) => {
    const { email } = await confirmed(`Forgetful ${uiLocale}`, { uiLocale })

    await app.service.requestPasswordReset(email, 'a visitor')

    const [message] = await app.mail.to(email)
    expect(message.subject).toBe(subject)
    expect(linkIn(message)).toMatch(new RegExp(`^https://www\\.example\\.com/${uiLocale}/reset-password\\?token=[\\w-]{43}$`))
    expect(await app.service.resetPassword(tokenIn(message), NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
    expect([await logsIn(email, PASSWORD), await logsIn(email, NEW_PASSWORD)]).toEqual([false, true])
  })

  test.each([
    ['has no account', async () => 'nobody-here@example.com'],
    ['is not confirmed', async () => (await createAccount(payload, 'Unconfirmed Learner')).email],
    ['belongs to a suspended account', async () => (await confirmed('Suspended Learner', { accountStatus: 'suspended' })).email],
  ])('is not offered to an address that %s', async (_, address) => {
    const email = await address()
    const [calls, before] = [app.mail.connections(), await everyTable(payload)]

    await app.service.requestPasswordReset(email, 'a visitor')

    expect(app.mail.connections()).toBe(calls)
    expect(await everyTable(payload)).toEqual(before)
  })

  test('finds the account whatever the case of the address', async () => {
    const { email } = await confirmed('Shouting Learner')

    await app.service.requestPasswordReset(` ${email.toUpperCase()} `, 'a visitor')

    expect(await app.mail.to(email)).toHaveLength(1)
  })

  test('is offered for an hour, and the database holds no token', async () => {
    const { email, id } = await confirmed('Careful Learner')

    const token = await tokenFor(email)

    const { docs } = await payload.find({ collection: 'account-links', overrideAccess: true, where: { user: { equals: id } } })
    const minutes = (Date.parse(docs[0].expiresAt) - Date.now()) / 60_000
    expect(minutes).toBeGreaterThan(59)
    expect(minutes).toBeLessThanOrEqual(60)
    expect(JSON.stringify(await everyTable(payload))).not.toContain(token)
  })

  describe('with a link that no longer works', () => {
    /** The link is refused, before and after the button, and no row of any table changes. */
    async function isDead(token: string, kind: 'confirm-address' | 'reset-password' = 'reset-password') {
      const before = await everyTable(payload)
      expect(await app.service.linkWorks(kind, token)).toBe(false)
      expect(await app.service.resetPassword(token, 'a-third-long-password')).toEqual({ kind: 'dead-link' })
      expect(await everyTable(payload)).toEqual(before)
    }

    test('used: changes nothing', async () => {
      const token = await tokenFor((await confirmed('Double Learner')).email)
      await app.service.resetPassword(token, NEW_PASSWORD)

      await isDead(token)
    })

    test('replaced by a newer one: changes nothing, and the newer one works', async () => {
      const { email } = await confirmed('Impatient Learner')
      const first = await tokenFor(email)
      await app.service.requestPasswordReset(email, 'a visitor')
      const second = tokenIn((await app.mail.to(email, 2))[1])

      await isDead(first)
      expect(await app.service.resetPassword(second, NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
    })

    test('expired: changes nothing', async () => {
      const { email, id } = await confirmed('Late Learner')
      const token = await tokenFor(email)
      await payload.update({
        collection: 'account-links',
        data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
        overrideAccess: true,
        where: { user: { equals: id } },
      })

      await isDead(token)
    })

    test('changed or made up: changes nothing', async () => {
      const token = await tokenFor((await confirmed('Curious Learner')).email)
      const { docs } = await payload.find({ collection: 'account-links', limit: 1, overrideAccess: true, sort: '-id' })

      for (const wrong of [token.slice(1), `${token}a`, token.toLowerCase(), '', ' ', 'a'.repeat(10_000), docs[0].tokenHash]) await isDead(wrong)
      expect(await app.service.linkWorks('reset-password', token)).toBe(true)
    })

    test('of an account suspended since: changes nothing', async () => {
      const { email, id } = await confirmed('Banned Learner')
      const token = await tokenFor(email)
      await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id, overrideAccess: true })

      const before = await everyTable(payload)
      expect(await app.service.resetPassword(token, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
      expect(await everyTable(payload)).toEqual(before)
    })

    test('to an address the account no longer has: changes nothing', async () => {
      const { email, id } = await confirmed('Moving Learner')
      const token = await tokenFor(email)
      await payload.update({ collection: 'users', data: { email: 'moved-learner@example.com' }, id, overrideAccess: true })

      await isDead(token)
    })

    test('from before the password was changed another way: changes nothing', async () => {
      const { email, id } = await confirmed('Remembering Learner')
      const token = await tokenFor(email)
      await payload.update({ collection: 'users', data: { password: NEW_PASSWORD }, id, overrideAccess: true })

      await isDead(token)
    })

    test('of a deleted account: changes nothing', async () => {
      const { email, id } = await confirmed('Deleted Learner')
      const token = await tokenFor(email)
      await payload.delete({ collection: 'users', id, overrideAccess: true })

      await isDead(token)
    })
  })

  test('opening the link changes nothing', async () => {
    const token = await tokenFor((await confirmed('Scanned Learner')).email)
    const before = await everyTable(payload)

    expect([await app.service.linkWorks('reset-password', token), await app.service.linkWorks('reset-password', token)]).toEqual([true, true])

    expect(await everyTable(payload)).toEqual(before)
    expect(await app.service.linkWorks('confirm-address', token)).toBe(false)
  })

  test.each([
    ['too short', 'short'],
    ['too long', 'a'.repeat(201)],
  ])('a password that is %s is refused, and the link still works', async (length, password) => {
    const token = await tokenFor((await confirmed(`Learner ${length}`)).email)

    expect(await app.service.resetPassword(token, password)).toMatchObject({ kind: 'invalid' })
    expect(await app.service.resetPassword(token, NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
  })

  test('ends every session and lifts the lock of five wrong passwords', async () => {
    const { email, id } = await confirmed('Locked Learner')
    const devices = [0, 1].map(() => payload.login({ collection: 'users', data: { email, password: PASSWORD } }))
    const tokens = (await Promise.all(devices)).map((login) => login.token)
    const signedIn = async (token?: string) =>
      (await payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })).user !== null
    expect(await Promise.all(tokens.map(signedIn))).toContain(true)
    for (let attempt = 1; attempt <= 5; attempt += 1) await logsIn(email, 'not-the-password')
    expect(await logsIn(email, PASSWORD)).toBe(false)

    await app.service.resetPassword(await tokenFor(email), NEW_PASSWORD)

    expect(await Promise.all(tokens.map(signedIn))).toEqual([false, false])
    const user = await payload.db.findOne<{ id: number; sessions: unknown[] }>({ collection: 'users', where: { id: { equals: id } } })
    expect(user?.sessions ?? []).toEqual([])
    expect(await logsIn(email, NEW_PASSWORD)).toBe(true)
  })

  test('signing in at once, as the page does, brings back no session that the reset ended, and has a session of its own (#170)', async () => {
    const { email } = await confirmed('Signed In After')
    const old = (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token
    const signedIn = async (token?: null | string) => (await payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })).user !== null
    expect(await signedIn(old)).toBe(true)

    await app.service.resetPassword(await tokenFor(email), NEW_PASSWORD)
    expect(await signedIn(old)).toBe(false)
    // As the page does: through the site's own sign-in, with the headers of the request.
    const { AuthService } = await import('@/features/auth/service')
    const fresh = (await new AuthService().login({ email, password: NEW_PASSWORD }, new Headers({ 'x-forwarded-for': '203.0.113.9' }))).token

    expect(await signedIn(fresh)).toBe(true)
    expect(await signedIn(old)).toBe(false)
  })

  test('a working link names its account, masked; one that does not work names none (#170)', async () => {
    const { email } = await confirmed('Masked Learner')
    const token = await tokenFor(email)

    expect(await app.service.addressOf('reset-password', token)).toBe(`${email[0]}•••${email.slice(email.indexOf('@'))}`)
    expect(await app.service.addressOf('invitation', token)).toBeNull()
    await app.service.resetPassword(token, NEW_PASSWORD)
    expect(await app.service.addressOf('reset-password', token)).toBeNull()
  })

  test('tells the account afterwards, in its language', async () => {
    const { email } = await confirmed('Informed Learner', { uiLocale: 'en' })
    const result = await app.service.resetPassword(await tokenFor(email), NEW_PASSWORD)
    if (result.kind !== 'reset') throw new Error(result.kind)

    await app.service.sendPasswordChanged(result.account)

    const notice = (await app.mail.to(email, 2))[1]
    expect(notice.subject).toBe('Your Vashabid password was changed')
    expect(linkIn(notice)).toBe('https://www.example.com/en/forgot-password')
  })

  describe('when something else happens at the same time', () => {
    const signedIn = async (token?: string) =>
      (await payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })).user !== null

    test('of two uses of one link only one counts', async () => {
      const { email } = await confirmed('Racing Learner')
      const token = await tokenFor(email)
      const passwords = ['the-first-password', 'the-second-password', 'the-third-password']

      const results = await Promise.all(passwords.map((password) => app.service.resetPassword(token, password)))

      expect(results.map(({ kind }) => kind).sort()).toEqual(['dead-link', 'dead-link', 'reset'])
      for (const [index, password] of passwords.entries()) expect(await logsIn(email, password)).toBe(results[index].kind === 'reset')
    })

    test('two requests leave one link that works', async () => {
      const { email, id } = await confirmed('Clicking Learner')

      await Promise.all([app.service.requestPasswordReset(email, 'a visitor'), app.service.requestPasswordReset(email, 'a visitor')])

      const tokens = (await app.mail.to(email, 2)).map(tokenIn)
      const working = await Promise.all(tokens.map((token) => app.service.linkWorks('reset-password', token)))
      expect(working.sort()).toEqual([false, true])
      expect((await payload.count({ collection: 'account-links', overrideAccess: true, where: { user: { equals: id } } })).totalDocs).toBe(1)
    })

    test('a login with the old password neither brings it back nor stays signed in', async () => {
      const { email } = await confirmed('Overlapping Learner')
      const token = await tokenFor(email)
      const { release, waiting } = heldWrite(payload)

      const login = payload.login({ collection: 'users', data: { email, password: PASSWORD } }).catch(() => null)
      await waiting
      await app.service.resetPassword(token, NEW_PASSWORD)
      release()

      expect(await signedIn((await login)?.token)).toBe(false)
      expect([await logsIn(email, PASSWORD), await logsIn(email, NEW_PASSWORD)]).toEqual([false, true])
    })

    test('a change of settings on another device is kept, but not its session or the old password', async () => {
      const { email, id } = await confirmed('Switching Learner')
      const device = await payload.login({ collection: 'users', data: { email, password: PASSWORD } })
      expect(await signedIn(device.token)).toBe(true)
      const token = await tokenFor(email)
      const { release, waiting } = heldWrite(payload)

      const change = payload.update({ collection: 'users', data: { supportMode: 'en' }, id, overrideAccess: true })
      await waiting
      await app.service.resetPassword(token, NEW_PASSWORD)
      release()

      expect(await change).toMatchObject({ supportMode: 'en' })
      expect(await signedIn(device.token)).toBe(false)
      expect([await logsIn(email, PASSWORD), await logsIn(email, NEW_PASSWORD)]).toEqual([false, true])
    })

    test('a deletion of the account goes through', async () => {
      const { email, id } = await confirmed('Torn Learner')
      const token = await tokenFor(email)

      await Promise.all([payload.delete({ collection: 'users', id, overrideAccess: true }), app.service.resetPassword(token, NEW_PASSWORD)])

      expect(await payload.findByID({ collection: 'users', disableErrors: true, id, overrideAccess: true })).toBeNull()
      expect((await payload.count({ collection: 'account-links', overrideAccess: true, where: { user: { equals: id } } })).totalDocs).toBe(0)
    })
  })
})
