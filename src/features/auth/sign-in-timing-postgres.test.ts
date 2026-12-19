// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'

const { hashed } = vi.hoisted(() => ({ hashed: vi.fn() }))
vi.mock('./hash-for-nothing', () => ({ hashForNothing: hashed }))
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', LOGIN_RATE_LIMIT: '1000' }))

/**
 * Every refused sign-in costs the work of a password hash (#166), however it comes, so that the time of the answer does
 * not tell whether an address has an account: Payload checks a password only for an account it may sign in.
 */
describe.skipIf(!process.env.DATABASE_URL)('the time of a refused sign-in (real Postgres)', { timeout: 60_000 }, () => {
  let payload: Payload
  let close: () => Promise<void>
  let known: string

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('signin166'))
    known = (await createAccount(payload, 'Timing Learner')).email
  }, 120_000)
  afterAll(() => close?.(), 60_000)
  beforeEach(() => hashed.mockReset())

  const signIn = (email: string, password: string) => payload.login({ collection: 'users', data: { email, password } }).then(() => 'signed in', () => 'refused')
  const overTheApi = (email: string, password: string) => restApi(payload).call('POST', 'users/login', null, { email, password })

  test('an address without an account, on the site and over the API', async () => {
    expect(await signIn('nobody@example.com', 'a-guess')).toBe('refused')
    expect(hashed).toHaveBeenCalledTimes(1)
    expect((await overTheApi('nobody@example.com', 'a-guess')).status).toBe(401)
    expect(hashed).toHaveBeenCalledTimes(2)
  })

  test('a blank password, for a known and an unknown address alike', async () => {
    expect(await signIn(known, ' ')).toBe('refused')
    expect(await signIn('nobody@example.com', ' ')).toBe('refused')
    expect((await overTheApi(known, ' ')).status).toBe(400)
    expect(hashed).toHaveBeenCalledTimes(3)
  })

  test('a locked account, which Payload refuses before the password', async () => {
    const { email } = await createAccount(payload, 'Locked Learner')
    for (let tries = 0; tries < 5; tries += 1) await signIn(email, 'a-guess')
    hashed.mockReset()
    expect(await signIn(email, PASSWORD)).toBe('refused')
    expect(hashed).toHaveBeenCalledTimes(1)
  })

  test('not where Payload checks the password itself', async () => {
    expect(await signIn(known, 'a-guess')).toBe('refused')
    expect(await signIn(known, PASSWORD)).toBe('signed in')
    expect(hashed).not.toHaveBeenCalled()
  })
})
