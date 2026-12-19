// @vitest-environment node
import { base64url, decodeJwt } from 'jose'
import { createLocalReq, logoutOperation, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'
import { SessionKeeper } from './session-keeper'
import { sessionRules } from './sign-in-rules'

/** Sessions that last 30 days and go on while they are used (#166), on a real Postgres. */
const url = process.env.DATABASE_URL
const DAY = 24 * 60 * 60 * 1000
const START = new Date('2030-03-01T08:00:00Z')

describe.skipIf(!url)('a session that is used goes on (real Postgres)', { timeout: 60_000 }, () => {
  let payload: Payload
  let close: () => Promise<void>
  let keeper: SessionKeeper
  let accounts = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('session166'))
    keeper = new SessionKeeper(async () => payload)
  }, 120_000)
  afterAll(() => close?.(), 60_000)
  afterEach(() => vi.useRealTimers())

  const at = (time: number) => vi.setSystemTime(new Date(time))
  const cookie = (token: string) => new Headers({ cookie: `payload-token=${token}` })

  /** Signs in at the start, as a new account. */
  async function signedIn() {
    vi.useFakeTimers({ toFake: ['Date'] })
    at(START.getTime())
    const { email, id } = await createAccount(payload, `Daily Learner ${(accounts += 1)}`)
    const { token } = await payload.login({ collection: 'users', data: { email, password: PASSWORD } })
    return { id, token: token! }
  }
  const sessionEnds = async (id: number) => {
    const user = await payload.db.findOne<{ id: number; sessions: { expiresAt: string }[] }>({ collection: 'users', where: { id: { equals: id } } })
    return user!.sessions.map(({ expiresAt }) => new Date(expiresAt).getTime())
  }

  test('a session lasts 30 days from signing in', async () => {
    const { id, token } = await signedIn()
    const { exp, iat } = decodeJwt(token)
    expect((exp! - iat!) * 1000).toBe(30 * DAY)
    expect(await sessionEnds(id)).toEqual([START.getTime() + 30 * DAY])
  })

  test('a token more than a day old is renewed for 30 days from now, and its session with it', async () => {
    const { id, token } = await signedIn()
    const later = START.getTime() + 29 * DAY
    at(later)

    const renewed = await keeper.extend(cookie(token))

    expect(renewed).not.toBeNull()
    expect(decodeJwt(renewed!.token).exp! * 1000).toBe(Math.floor(later / 1000) * 1000 + 30 * DAY)
    expect(await sessionEnds(id)).toEqual([later + 30 * DAY])
    // A month after signing in, the renewed token still holds.
    at(START.getTime() + 40 * DAY)
    expect((await payload.auth({ headers: cookie(renewed!.token) })).user?.id).toBe(id)
  })

  test('a token of less than a day is left as it is: one renewal a day at most', async () => {
    const { id, token } = await signedIn()
    at(START.getTime() + DAY - 60_000)

    expect(await keeper.extend(cookie(token))).toBeNull()
    expect(await sessionEnds(id)).toEqual([START.getTime() + 30 * DAY])
  })

  test('an ended session, a suspended account or no token is not renewed', async () => {
    const { id, token } = await signedIn()
    at(START.getTime() + 2 * DAY)
    await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id, overrideAccess: true })
    expect(await keeper.extend(cookie(token))).toBeNull()

    const other = await signedIn()
    at(START.getTime() + 2 * DAY)
    await payload.db.updateOne({ collection: 'users', data: { sessions: [] }, id: other.id })
    expect(await keeper.extend(cookie(other.token))).toBeNull()
    expect(await keeper.extend(new Headers())).toBeNull()
    expect(await keeper.extend(cookie('not-a-token'))).toBeNull()
  })

  test('only the cookie, as Payload verifies it, decides: a forged old cookie beside a fresh token renews nothing (#166)', async () => {
    const { id, token } = await signedIn()
    at(START.getTime() + 2 * DAY)
    const fresh = (await payload.login({ collection: 'users', data: { email: (await payload.findByID({ collection: 'users', id, overrideAccess: true })).email, password: PASSWORD } })).token!
    const { sid } = decodeJwt(fresh)
    const part = (value: object) => base64url.encode(JSON.stringify(value))
    const forged = `${part({ alg: 'none' })}.${part({ collection: 'users', email: 'x@example.com', exp: 4_000_000_000, iat: 0, id, sid })}.`
    const before = await sessionEnds(id)

    expect(await keeper.extend(new Headers({ authorization: `JWT ${fresh}`, cookie: `payload-token=${forged}` }))).toBeNull()
    // The fresh token alone is less than a day old.
    expect(await keeper.extend(cookie(fresh))).toBeNull()
    expect(await keeper.extend(new Headers({ authorization: `JWT ${fresh}`, cookie: `payload-token=${fresh}` }))).toBeNull()
    expect(await sessionEnds(id)).toEqual(before)
    // The old real token still renews its own session.
    expect(await keeper.extend(cookie(token))).not.toBeNull()
  })

  test('a session is renewed at most once a day, also from an older token of it (#166)', async () => {
    const { id, token } = await signedIn()
    at(START.getTime() + 2 * DAY)
    expect(await keeper.extend(cookie(token))).not.toBeNull()
    const once = await sessionEnds(id)
    at(START.getTime() + 2 * DAY + 60_000)
    expect(await keeper.extend(cookie(token))).toBeNull()
    expect(await sessionEnds(id)).toEqual(once)
  })

  test(`a session ends ${sessionRules.signInAgainAfterSeconds / 86_400} days after signing in: renewed only while it still ends by then (#166)`, async () => {
    const { id, token: first } = await signedIn()
    const limit = START.getTime() + sessionRules.signInAgainAfterSeconds * 1000
    let token = first
    for (const day of [29, 58]) {
      at(START.getTime() + day * DAY)
      const renewed = await keeper.extend(cookie(token))
      expect(renewed, `day ${day}`).not.toBeNull()
      token = renewed!.token
    }
    // Renewed on day 60, it ends just on day 90.
    at(limit - 30 * DAY)
    const last = await keeper.extend(cookie(token))
    expect(last).not.toBeNull()
    expect(await sessionEnds(id)).toEqual([limit])
    // On day 61 it would go on past day 90.
    at(limit - 29 * DAY)
    expect(await keeper.extend(cookie(last!.token))).toBeNull()

    at(limit - 60_000)
    expect((await payload.auth({ headers: cookie(last!.token) })).user?.id).toBe(id)
    at(limit + 60_000)
    expect((await payload.auth({ headers: cookie(last!.token) })).user).toBeNull()
  })

  test('Payload\'s own refresh over the API keeps to the same end (#166)', async () => {
    const { token } = await signedIn()
    const refresh = (as: string) => restApi(payload).call('POST', 'users/refresh-token', { email: '', id: 0, token: as })
    let renewed = token
    for (const day of [29, 58]) {
      at(START.getTime() + day * DAY)
      const allowed = await refresh(renewed)
      expect(allowed.status, `day ${day}`).toBe(200)
      renewed = (allowed.body as { refreshedToken: string }).refreshedToken
    }
    at(START.getTime() + sessionRules.signInAgainAfterSeconds * 1000 - 29 * DAY)
    expect((await refresh(renewed)).status).toBe(403)
  })

  test('a sign-out while the session is renewed leaves it ended (#166)', async () => {
    const { id, token } = await signedIn()
    at(START.getTime() + 2 * DAY)
    const signOut = async () => {
      const { user } = await payload.auth({ headers: cookie(token) })
      await logoutOperation({ collection: payload.collections.users, req: await createLocalReq({ user: user ?? undefined }, payload) })
    }
    // The sign-out comes right after the renewal has read the sessions in its transaction, before it writes them.
    const findOne = payload.db.findOne.bind(payload.db)
    let signedOut: Promise<void> | null = null
    const spy = vi.spyOn(payload.db, 'findOne').mockImplementation(async (args) => {
      const found = await findOne(args)
      if (!signedOut && args.collection === 'users' && args.req?.transactionID) {
        signedOut = signOut()
        // Done, or held back by a lock the renewal holds.
        await Promise.race([signedOut, new Promise((resolve) => setTimeout(resolve, 1000))])
      }
      return found
    })
    try {
      const renewal = await keeper.extend(cookie(token))
      // Whichever came first, the renewal ends without an error.
      expect(renewal === null || typeof renewal.token === 'string').toBe(true)
      await signedOut
    } finally {
      spy.mockRestore()
    }
    expect(signedOut).not.toBeNull()
    expect(await sessionEnds(id)).toEqual([])
    expect((await payload.auth({ headers: cookie(token) })).user).toBeNull()
  })
})
