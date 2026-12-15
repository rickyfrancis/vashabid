// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import type { User } from '@payload-types'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/**
 * `payload.config.ts` wraps the database adapter twice: pages are read by id
 * (#115) and a deleted user stays deleted (#106). Users pass through both.
 * Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('the wrapped database adapter (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount
  const learners: TestAccount[] = []

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('wrappers106'))
    api = restApi(payload)
    admin = await api.account('listing admin', 'admin')
    for (let index = 0; index < 8; index += 1) learners.push(await createAccount(payload, `Listed Learner ${index}`))
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  /** The emails on every page of the admin's list; the sort leaves the learners undecided. */
  async function pages(): Promise<string[][]> {
    const found: string[][] = []
    for (let page = 1; ; page += 1) {
      const { body, status } = await api.call('GET', `users?limit=3&page=${page}&sort=role&depth=0`, admin)
      expect(status).toBe(200)
      found.push(body.docs.map(({ email }: { email: string }) => email))
      if (!body.hasNextPage) return found
    }
  }

  test('pages of users, a login and a deletion work through both', async () => {
    const everybody = [admin, ...learners].map(({ email }) => email).sort()
    const before = await pages()
    expect(before.map(({ length }) => length)).toEqual([3, 3, 3])
    expect(before.flat().sort()).toEqual(everybody)

    const [leaving, staying] = [learners[4], learners[5]]
    for (const { email } of [leaving, staying]) {
      const { token } = await payload.login({ collection: 'users', data: { email, password: PASSWORD } })
      expect((await api.call('GET', 'users/me', { email, id: 0, token: token ?? '' })).body.user.email).toBe(email)
    }

    // What a login that overlaps the deletion has read, and writes back whole.
    const read = await payload.db.findOne<User>({ collection: 'users', where: { id: { equals: leaving.id } } })
    expect(read).toMatchObject({ email: leaving.email, hash: expect.any(String) })

    const { AccountService } = await import('@/features/account/service')
    expect(await new AccountService().deleteOwnAccount(leaving, PASSWORD)).toEqual({ kind: 'deleted' })
    await payload.db.updateOne({ collection: 'users', data: { ...read }, id: leaving.id })

    expect((await pages()).flat().sort()).toEqual(everybody.filter((email) => email !== leaving.email))
  }, 60_000)
})
