// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'

/**
 * How many sign-ins a visitor may fail (#125), on a real Postgres. Every test has visitors of its own. Runs where a
 * database server is configured.
 */
const url = process.env.DATABASE_URL

const WRONG = 'not-the-password'

// Checking a password takes a while, by design.
describe.skipIf(!url)('how many sign-ins a visitor may fail (real Postgres)', { timeout: 60_000 }, () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let accounts = 0
  let visitors = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('login125'))
    api = restApi(payload)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const someAccounts = (count: number, options?: Parameters<typeof createAccount>[2]) =>
    Promise.all(Array.from({ length: count }, () => createAccount(payload, `Account ${(accounts += 1)}`, options)))

  /** The headers of a visitor with an address of their own. */
  function visitor() {
    visitors += 1
    return { 'x-forwarded-for': `203.0.113.${visitors}` }
  }

  const signIn = (from: Record<string, string>, { email }: Pick<TestAccount, 'email'>, password = PASSWORD) =>
    api.call('POST', 'users/login', null, { email, password }, { headers: from })

  /** How many wrong passwords each account has had. */
  const wrongPasswords = async (of: TestAccount[]) =>
    Promise.all(
      of.map(async ({ id }) => {
        const user = await payload.findByID({ collection: 'users', id, overrideAccess: true, showHiddenFields: true })
        return user.loginAttempts
      }),
    )

  test('after 20, over different accounts, the next one is refused with the right password too', async () => {
    const from = visitor()
    const tried = await someAccounts(5)
    const [untouched] = await someAccounts(1)
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await signIn(from, tried[attempt % 5], WRONG)).status).toBe(401)
    }

    const { body, status } = await signIn(from, untouched)
    expect(status).toBe(429)
    expect(body.errors[0].message).toBe('Too many sign-in attempts. Please try again later.')
    expect((await signIn(visitor(), untouched)).status).toBe(200)
  })
  test('signing in successfully uses nothing up', async () => {
    const from = visitor()
    const [account] = await someAccounts(1)
    for (let time = 0; time < 21; time += 1) expect((await signIn(from, account)).status).toBe(200)
  })
  test('calls of our own code, without any request, are not limited', async () => {
    const [account, ...tried] = await someAccounts(6)
    const logIn = ({ email }: TestAccount, password: string) =>
      payload.login({ collection: 'users', data: { email, password } }).then(() => 200, ({ status }) => status)

    for (let attempt = 0; attempt < 20; attempt += 1) expect(await logIn(tried[attempt % 5], WRONG)).toBe(401)
    expect(await logIn(account, PASSWORD)).toBe(200)
  })
  test('the sign-in page, the API and the deletion of an account share the limit', async () => {
    const from = visitor()
    const [own, ...tried] = await someAccounts(6)
    // Imported once the database is this test's own: the modules read the Payload config.
    const { AccountService } = await import('@/features/account/service')
    const { AuthService } = await import('./service')
    const onThePage = ({ email }: TestAccount, password: string) =>
      new AuthService().login({ email, password }, new Headers(from))
    const deleting = (password: string) => new AccountService().deleteOwnAccount(own, password, new Headers(from))

    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect(await onThePage(tried[attempt % 5], WRONG)).toEqual({ kind: 'invalid-credentials' })
    }
    for (let attempt = 0; attempt < 6; attempt += 1) expect((await signIn(from, tried[attempt % 5], WRONG)).status).toBe(401)
    for (let attempt = 0; attempt < 4; attempt += 1) expect(await deleting(WRONG)).toEqual({ kind: 'wrong-password' })

    expect(await onThePage(tried[0], PASSWORD)).toEqual({ kind: 'rate-limited' })
    expect((await signIn(from, tried[0])).status).toBe(429)
    expect(await deleting(PASSWORD)).toEqual({ kind: 'rate-limited' })
    expect(await wrongPasswords([own])).toEqual([4])
  })
  test('50 at once lead to 20 password checks, and the refused ones don’t count toward a lock', async () => {
    const from = visitor()
    const tried = await someAccounts(50)

    const statuses = await Promise.all(tried.map(async (account) => (await signIn(from, account, WRONG)).status))

    expect(statuses.filter((status) => status === 401)).toHaveLength(20)
    expect(statuses.filter((status) => status === 429)).toHaveLength(30)
    // A checked wrong password counts toward the lock of its account.
    expect(await wrongPasswords(tried)).toEqual(statuses.map((status) => (status === 401 ? 1 : 0)))
  })

  test('an unknown address, a suspended account and a locked one count as a wrong password does', async () => {
    const from = visitor()
    const [locked, account] = await someAccounts(2)
    const [suspended] = await someAccounts(1, { accountStatus: 'suspended' })
    for (let attempt = 0; attempt < 5; attempt += 1) await signIn(from, locked, WRONG)

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await signIn(from, { email: 'nobody@example.com' })).status).toBe(401)
      expect((await signIn(from, suspended)).status).toBe(401)
      expect((await signIn(from, locked)).status).not.toBe(200)
    }

    for (const { email } of [account, suspended, locked, { email: 'nobody@example.com' }]) {
      expect((await signIn(from, { email })).status).toBe(429)
    }
  })
})
