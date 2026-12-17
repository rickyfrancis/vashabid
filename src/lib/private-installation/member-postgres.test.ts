// @vitest-environment node
import { createHash } from 'node:crypto'
import { connect, createServer, type AddressInfo, type Socket } from 'node:net'

import { SignJWT } from 'jose'
import { JWT_AUTH_VERSION, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { closeMemberCheck, isMember } from './member'

/** Who counts as signed in on a site for members only (#130): the same as everywhere else on the site. */
describe.skipIf(!process.env.DATABASE_URL)('a member (real Postgres)', () => {
  let close: () => Promise<void>
  let payload: Payload
  let made = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('member130'))
  }, 180_000)
  afterAll(async () => {
    await closeMemberCheck()
    await close?.()
  }, 60_000)

  const signIn = async ({ email }: TestAccount) =>
    (await payload.login({ collection: 'users', data: { email, password: PASSWORD } })).token ?? ''
  async function member(options = {}) {
    const account = await createAccount(payload, `member ${(made += 1)}`, options)
    return { account, token: await signIn(account) }
  }
  /** Whether the rest of the site takes the token too: a difference would send people in circles. */
  const signedIn = async (token: string) =>
    (await payload.auth({ headers: new Headers({ cookie: `payload-token=${token}` }) })).user?.accountStatus === 'active'
  const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as Record<string, unknown>
  const sign = (data: Record<string, unknown>, secret = payload.secret, expires: number | string = '1h', header: object = { authVersion: JWT_AUTH_VERSION }) =>
    new SignJWT(data).setProtectedHeader({ alg: 'HS256', ...header, typ: 'JWT' }).setIssuedAt().setExpirationTime(expires).sign(new TextEncoder().encode(secret))

  test.each(['learner', 'editor', 'admin'])('is a signed-in %s, on each of their devices', async (role) => {
    const { account, token } = await member({ role })
    const other = await signIn(account)

    expect([await isMember(token), await isMember(other)]).toEqual([true, true])
  })

  test('is not somebody without a session, or with something else in its place', async () => {
    for (const token of [undefined, '', 'x', 'a.b.c', '..', '"']) expect(await isMember(token)).toBe(false)
  })

  test('is not somebody with a forged one', async () => {
    const { token } = await member()
    const [header, body, signature] = token.split('.')
    const { exp, iat, ...own } = claims(token)
    expect([typeof exp, typeof iat]).toEqual(['number', 'number'])
    const none = Buffer.from(JSON.stringify({ alg: 'none', authVersion: 1, typ: 'JWT' })).toString('base64url')
    const changed = Buffer.from(JSON.stringify({ ...claims(token), role: 'admin' })).toString('base64url')

    // The same claims, signed as the app does, do count: what fails below fails for the reason it names.
    expect(await isMember(await sign(own))).toBe(true)
    for (const forged of [
      `${header}.${body}.`,
      `${header}.${body}.${signature.split('').reverse().join('')}`,
      `${header}.${changed}.${signature}`,
      `${none}.${body}.`,
      `${none}.${body}.${signature}`,
      await sign(own, 'another-secret'),
      await sign(own, ''.padEnd(32, '0')),
      await sign(own, createHash('sha256').update('').digest('hex').slice(0, 32)),
    ]) {
      expect(await isMember(forged)).toBe(false)
      expect(await signedIn(forged)).toBe(false)
    }
  })

  test("is not somebody with a token of another version of Payload's", async () => {
    const { token } = await member()
    const { exp, iat, ...own } = claims(token)
    expect([typeof exp, typeof iat]).toEqual(['number', 'number'])

    for (const header of [{}, { authVersion: JWT_AUTH_VERSION + 1 }, { authVersion: String(JWT_AUTH_VERSION) }, { authVersion: null }]) {
      const other = await sign(own, payload.secret, '1h', header)
      expect([header, await isMember(other), await signedIn(other)]).toEqual([header, false, false])
    }
  })

  test('is not somebody whose session has expired', async () => {
    const { account, token } = await member()
    const { exp, iat, ...own } = claims(token)
    expect(exp).toBeGreaterThan(Number(iat))
    expect(await isMember(await sign(own, payload.secret, Math.floor(Date.now() / 1000) - 1))).toBe(false)

    // Also when only the database says so.
    const user = await payload.findByID({ collection: 'users', id: account.id, overrideAccess: true, showHiddenFields: true })
    const sessions = (user.sessions ?? []).map((session) => ({ ...session, expiresAt: new Date(Date.now() - 1000).toISOString() }))
    await payload.db.updateOne({ collection: 'users', data: { ...user, sessions }, id: account.id })
    expect(await isMember(token)).toBe(false)
  })

  describe('when the database does not answer', () => {
    /** Stands between the check and the database, and can fall silent as one does that hangs. */
    async function between() {
      const real = new URL(process.env.DATABASE_URL!)
      const sockets = new Set<Socket>()
      let silent = false
      const server = createServer((client) => {
        const database = connect(Number(real.port), real.hostname)
        for (const socket of [client, database]) {
          sockets.add(socket)
          socket.on('error', () => {})
        }
        client.on('data', (data) => silent || database.write(data))
        database.on('data', (data) => silent || client.write(data))
      })
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const { port } = server.address() as AddressInfo
      await closeMemberCheck()
      vi.stubEnv('DATABASE_URL', Object.assign(new URL(real), { hostname: '127.0.0.1', port: String(port) }).href)
      return {
        close: async () => {
          await closeMemberCheck()
          vi.unstubAllEnvs()
          for (const socket of sockets) socket.destroy()
          await new Promise((resolve) => server.close(resolve))
        },
        fallSilent: () => void (silent = true),
      }
    }

    test.each(['before a connection is there', 'on a connection that worked'])('is an error within seconds: %s', async (moment) => {
      const { token } = await member()
      const database = await between()
      try {
        if (moment === 'on a connection that worked') expect(await isMember(token)).toBe(true)
        database.fallSilent()
        const asked = Date.now()

        await expect(isMember(token)).rejects.toThrow()
        expect(Date.now() - asked).toBeLessThan(7_000)
      } finally {
        await database.close()
      }
      expect(await isMember(token)).toBe(true)
    }, 30_000)
  })

  test('is not a token for another session, another account, another collection or none', async () => {
    const { token } = await member()
    const other = claims((await member()).token)
    const { exp, iat, ...own } = claims(token)
    expect(exp).toBeGreaterThan(Number(iat))
    for (const wrong of [
      { ...own, sid: other.sid },
      { ...own, id: other.id },
      { ...own, sid: undefined },
      { ...own, sid: 1 },
      { ...own, id: undefined },
      { ...own, id: 'x' },
      { ...own, id: 2 ** 40 },
      { ...own, collection: 'words' },
    ]) {
      expect(await isMember(await sign(wrong)), JSON.stringify(wrong)).toBe(false)
    }
  })

  test('stops being one at once by signing out, on that device only', async () => {
    const { account, token } = await member()
    const other = await signIn(account)

    // Loaded here: it brings the Payload config along, which has to see the test's database.
    const { AuthService } = await import('@/features/auth/service')
    await new AuthService().logout(new Headers({ cookie: `payload-token=${token}` }))

    expect([await isMember(token), await isMember(other)]).toEqual([false, true])
    expect([await signedIn(token), await signedIn(other)]).toEqual([false, true])
  })

  test('stops being one at once when an admin suspends the account, and is one again when that ends', async () => {
    const { account, token } = await member()
    const admin = { accountStatus: 'active', collection: 'users', id: 0, role: 'admin' } as never
    const set = (accountStatus: 'active' | 'suspended') =>
      payload.update({ collection: 'users', data: { accountStatus }, id: account.id, overrideAccess: false, user: admin })

    await set('suspended')
    expect([await isMember(token), await signedIn(token)]).toEqual([false, false])
    await set('active')
    expect([await isMember(token), await signedIn(token)]).toEqual([true, true])
  })

  test('stops being one at once with a new password and with the deletion of the account', async () => {
    const changed = await member({ addressConfirmed: true })
    const deleted = await member()

    await payload.update({ collection: 'users', data: { password: 'another-long-password' }, id: changed.account.id, overrideAccess: true })
    await payload.delete({ collection: 'users', id: deleted.account.id, overrideAccess: true })

    expect([await isMember(changed.token), await isMember(deleted.token)]).toEqual([false, false])
  })
})
