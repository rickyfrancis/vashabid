// @vitest-environment node
import { createLocalReq, logoutOperation, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createAccount, everyTable, PASSWORD } from '@/features/account/test-support/accounts'
import { restApi } from '@/test/rest-api'
import { accountLinksApp, heldWrite, linkIn, NEW_PASSWORD, tokenIn, type AccountLinksApp } from './test-support/app'

/** Confirming an account's address (#107), on a real Postgres and a mail server of the test's own. */
describe.skipIf(!process.env.DATABASE_URL)('the address of an account (real Postgres)', () => {
  let app: AccountLinksApp
  let payload: Payload
  let api: ReturnType<typeof restApi>

  beforeAll(async () => {
    app = await accountLinksApp('confirm107')
    payload = app.payload
    api = restApi(payload)
  }, 180_000)
  afterAll(() => app?.close(), 60_000)

  const isConfirmed = async (id: number) =>
    (await payload.findByID({ collection: 'users', id, overrideAccess: true })).addressConfirmed

  async function tokenFor(email: string) {
    await app.service.requestConfirmation(email, 'a visitor')
    return tokenIn((await app.mail.to(email)).at(-1)!)
  }

  test.each([
    ['en', 'Confirm your email address for Vashabid'],
    ['bn', 'ভাষাবিদের জন্য আপনার ইমেইল ঠিকানা নিশ্চিত করুন'],
  ] as const)('is confirmed with the link in the email, in the language of the account (%s)', async (uiLocale, subject) => {
    const { email, id } = await createAccount(payload, `New Learner ${uiLocale}`, { uiLocale })

    await app.service.requestConfirmation(email, 'a visitor')

    const [message] = await app.mail.to(email)
    expect(message.subject).toBe(subject)
    expect(linkIn(message)).toMatch(new RegExp(`^https://www\\.example\\.com/${uiLocale}/confirm-address\\?token=[\\w-]{43}$`))
    expect(await isConfirmed(id)).toBe(false)
    expect(await app.service.confirmAddress(tokenIn(message))).toEqual({ kind: 'confirmed' })
    expect(await isConfirmed(id)).toBe(true)
  })

  test('lets the account set a new password by email once it is confirmed', async () => {
    const { email } = await createAccount(payload, 'Trusting Learner')
    await app.service.requestPasswordReset(email, 'a visitor')
    expect(app.mail.emails.filter(({ to }) => to.includes(email))).toEqual([])

    await app.service.confirmAddress(await tokenFor(email))
    await app.service.requestPasswordReset(email, 'a visitor')

    expect(await app.service.resetPassword(tokenIn((await app.mail.to(email, 2))[1]), NEW_PASSWORD)).toMatchObject({ kind: 'reset' })
  })

  test('is not asked for again once it is confirmed, nor for a suspended account or an unknown address', async () => {
    const accounts = [
      await createAccount(payload, 'Done Learner', { addressConfirmed: true }),
      await createAccount(payload, 'Suspended Learner', { accountStatus: 'suspended' }),
      { email: 'nobody-here@example.com' },
    ]
    const calls = app.mail.connections()

    for (const { email } of accounts) await app.service.requestConfirmation(email, 'a visitor')

    expect(app.mail.connections()).toBe(calls)
  })

  test('is asked for with a link that works for three days', async () => {
    const { email, id } = await createAccount(payload, 'Slow Learner')
    await tokenFor(email)

    const { docs } = await payload.find({ collection: 'account-links', overrideAccess: true, where: { user: { equals: id } } })
    const hours = (Date.parse(docs[0].expiresAt) - Date.now()) / 3_600_000
    expect(hours).toBeGreaterThan(71.9)
    expect(hours).toBeLessThanOrEqual(72)
  })

  test('is not confirmed by opening the link', async () => {
    const { email } = await createAccount(payload, 'Scanned Learner')
    const token = await tokenFor(email)
    const before = await everyTable(payload)

    expect(await app.service.linkWorks('confirm-address', token)).toBe(true)

    expect(await everyTable(payload)).toEqual(before)
  })

  describe('with a link that does not work', () => {
    async function isDead(token: string) {
      const before = await everyTable(payload)
      expect(await app.service.linkWorks('confirm-address', token)).toBe(false)
      expect(await app.service.confirmAddress(token)).toEqual({ kind: 'dead-link' })
      expect(await everyTable(payload)).toEqual(before)
    }

    test('used, replaced, changed or made up: changes nothing', async () => {
      const { email } = await createAccount(payload, 'Repeating Learner')
      const first = await tokenFor(email)
      await app.service.requestConfirmation(email, 'a visitor')
      const second = tokenIn((await app.mail.to(email, 2))[1])

      for (const token of [first, second.slice(1), `${second}a`, '']) await isDead(token)
      await app.service.confirmAddress(second)
      await isDead(second)
    })

    test('expired: changes nothing', async () => {
      const { email, id } = await createAccount(payload, 'Late Learner')
      const token = await tokenFor(email)
      await payload.update({
        collection: 'account-links',
        data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
        overrideAccess: true,
        where: { user: { equals: id } },
      })

      await isDead(token)
    })

    test('for a new password: changes nothing, and the other way round', async () => {
      const unconfirmed = await createAccount(payload, 'Confused Learner')
      const confirmed = await createAccount(payload, 'Sure Learner', { addressConfirmed: true })
      const confirmToken = await tokenFor(unconfirmed.email)
      await app.service.requestPasswordReset(confirmed.email, 'a visitor')
      const resetToken = tokenIn((await app.mail.to(confirmed.email))[0])

      await isDead(resetToken)
      const before = await everyTable(payload)
      expect(await app.service.resetPassword(confirmToken, NEW_PASSWORD)).toEqual({ kind: 'dead-link' })
      expect(await everyTable(payload)).toEqual(before)
    })

    test('to an address the account no longer has: changes nothing', async () => {
      const { email, id } = await createAccount(payload, 'Moving Learner')
      const token = await tokenFor(email)
      await payload.update({ collection: 'users', data: { email: 'moved-learner@example.com' }, id, overrideAccess: true })

      await isDead(token)
    })
  })

  describe('when something else writes the account at the same time', () => {
    const login = (email: string) => payload.login({ collection: 'users', data: { email, password: PASSWORD } })
    const session = (token?: string) => payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })
    const signedIn = async (token?: string) => (await session(token)).user !== null
    const update = (id: number, data: object) => payload.update({ collection: 'users', data, id, overrideAccess: true })
    const address = async (id: number) => {
      const { addressConfirmed, email } = await payload.findByID({ collection: 'users', id, overrideAccess: true })
      return { addressConfirmed, email }
    }

    test('a login leaves it confirmed, and stays signed in', async () => {
      const { email, id } = await createAccount(payload, 'Arriving Learner')
      const token = await tokenFor(email)
      const { release, waiting } = heldWrite(payload)

      const arriving = login(email)
      await waiting
      expect(await app.service.confirmAddress(token)).toEqual({ kind: 'confirmed' })
      release()

      expect(await signedIn((await arriving).token)).toBe(true)
      expect(await isConfirmed(id)).toBe(true)
    })

    test('a logout leaves it confirmed, and ends the session', async () => {
      const { email, id } = await createAccount(payload, 'Leaving Learner')
      const device = await login(email)
      const { user } = await session(device.token)
      const token = await tokenFor(email)
      const { release, waiting } = heldWrite(payload)

      const req = await createLocalReq({ user: user! }, payload)
      const leaving = logoutOperation({ collection: payload.collections.users, req })
      await waiting
      await app.service.confirmAddress(token)
      release()
      await leaving

      expect(await signedIn(device.token)).toBe(false)
      expect(await isConfirmed(id)).toBe(true)
    })

    test('a change of settings is kept and leaves it confirmed', async () => {
      const { email, id } = await createAccount(payload, 'Adjusting Learner')
      const token = await tokenFor(email)
      const { release, waiting } = heldWrite(payload)

      const change = update(id, { supportMode: 'en' })
      await waiting
      await app.service.confirmAddress(token)
      release()

      expect(await change).toMatchObject({ addressConfirmed: true, supportMode: 'en' })
    })

    test('a login does not confirm again what an admin has just unticked', async () => {
      const { email, id } = await createAccount(payload, 'Doubted Learner', { addressConfirmed: true })
      const { release, waiting } = heldWrite(payload)

      const arriving = login(email)
      await waiting
      await update(id, { addressConfirmed: false })
      release()

      expect(await signedIn((await arriving).token)).toBe(true)
      expect(await isConfirmed(id)).toBe(false)
    })

    test('a login brings back neither the old address nor its confirmation', async () => {
      const { email, id } = await createAccount(payload, 'Moving Learner', { addressConfirmed: true })
      const { release, waiting } = heldWrite(payload)

      const arriving = login(email)
      await waiting
      await update(id, { email: 'moving-learner-2@example.com' })
      release()

      expect(await signedIn((await arriving).token)).toBe(true)
      expect(await address(id)).toEqual({ addressConfirmed: false, email: 'moving-learner-2@example.com' })
    })

    test('a login does not hand the confirmation of the new address to the old one', async () => {
      const { email, id } = await createAccount(payload, 'Relocated Learner')
      const { release, waiting } = heldWrite(payload)

      const arriving = login(email)
      await waiting
      await update(id, { email: 'relocated-learner-2@example.com' })
      await app.service.confirmAddress(await tokenFor('relocated-learner-2@example.com'))
      release()
      await arriving

      expect(await address(id)).toEqual({ addressConfirmed: true, email: 'relocated-learner-2@example.com' })
    })
  })

  // Each test signs in several accounts over the API, which takes longer than the default 5 s on a busy machine.
  describe('over the API', { timeout: 60_000 }, () => {
    const patch = (id: number, data: object, as: Awaited<ReturnType<typeof api.account>>) => api.call('PATCH', `users/${id}`, as, data)

    test('cannot be confirmed by a visitor who signs up, by the learner or by an editor', async () => {
      const signedUp = await api.call('POST', 'users', null, {
        addressConfirmed: true,
        displayName: 'Sly Learner',
        email: 'sly-learner@example.com',
        password: PASSWORD,
        uiLocale: 'en',
      })
      expect(signedUp.body.doc.addressConfirmed).toBe(false)

      const learner = await api.account('api learner', 'learner')
      await patch(learner.id, { addressConfirmed: true, displayName: 'Changed' }, learner)
      expect(await isConfirmed(learner.id)).toBe(false)
      await patch(learner.id, { addressConfirmed: true, supportMode: 'bn' }, await api.account('api editor', 'editor'))
      expect(await isConfirmed(learner.id)).toBe(false)
    })

    test('can be confirmed by an admin', async () => {
      const learner = await api.account('helped learner', 'learner')

      await patch(learner.id, { addressConfirmed: true }, await api.account('api admin', 'admin'))

      expect(await isConfirmed(learner.id)).toBe(true)
    })

    test('can be taken back by an admin, for one account or for several at once', async () => {
      const admin = await api.account('doubting admin', 'admin')
      const ids: number[] = []
      for (const name of ['Doubt One', 'Doubt Two', 'Doubt Three']) ids.push((await createAccount(payload, name, { addressConfirmed: true })).id)

      await patch(ids[0], { addressConfirmed: false }, admin)
      expect(await Promise.all(ids.map(isConfirmed))).toEqual([false, true, true])

      await api.call('PATCH', `users?where[id][in]=${ids.join(',')}`, admin, { addressConfirmed: false })
      expect(await Promise.all(ids.map(isConfirmed))).toEqual([false, false, false])
    })

    test('counts as confirmed for editors and admins an admin makes, not for learners', async () => {
      const admin = await api.account('making admin', 'admin')
      const make = async (role: string) =>
        (
          await api.call('POST', 'users', admin, {
            accountStatus: 'active',
            displayName: role,
            email: `made-${role}@example.com`,
            password: PASSWORD,
            role,
            supportMode: 'en',
            uiLocale: 'en',
          })
        ).body.doc.addressConfirmed

      expect([await make('admin'), await make('editor'), await make('learner')]).toEqual([true, true, false])
    })

    test('has to be confirmed again when it changes, whoever changes it', async () => {
      const admin = await api.account('changing admin', 'admin')
      const { id } = await createAccount(payload, 'Own Changes', { addressConfirmed: true })
      const { token } = await payload.login({ collection: 'users', data: { email: 'own-changes@example.com', password: PASSWORD } })
      const own = { email: 'own-changes@example.com', id, token: token ?? '' }

      await patch(id, { email: 'OWN-changes@example.com' }, own)
      expect(await isConfirmed(id)).toBe(true)
      await patch(id, { email: 'own-changes-2@example.com' }, own)
      expect(await isConfirmed(id)).toBe(false)

      await patch(id, { addressConfirmed: true }, admin)
      // The admin's form sends every field.
      await patch(id, { addressConfirmed: true, email: 'own-changes-3@example.com' }, admin)
      expect(await isConfirmed(id)).toBe(false)
    })

    test.each(['account-links', 'email-counts'])('%s is closed to everybody', async (collection) => {
      const admin = await api.account(`curious admin of ${collection}`, 'admin')
      for (const as of [admin, null]) {
        expect((await api.call('GET', collection, as)).status).toBe(403)
        expect((await api.call('POST', collection, as, {})).status).toBe(403)
        expect((await api.call('DELETE', `${collection}?where[id][exists]=true`, as)).status).toBe(403)
      }
    })
  })
})
