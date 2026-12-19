// @vitest-environment node
import { decodeJwt } from 'jose'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { SessionKeeper } from './session-keeper'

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
})
