// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: () => {} }))

/** Accounts by invitation (#130): every way to make an account, for everybody who is not an admin. */
describe.skipIf(!process.env.DATABASE_URL)('with SIGNUP=invitation (real Postgres)', () => {
  let close: () => Promise<void>
  let payload: Payload
  let api: ReturnType<typeof restApi>

  const someone = (name: string) => ({
    displayName: name,
    email: `${name}@example.com`,
    password: 'a-long-enough-password',
    supportMode: 'en' as const,
    uiLocale: 'en' as const,
  })
  const accounts = async () => (await payload.count({ collection: 'users', overrideAccess: true })).totalDocs

  beforeAll(async () => {
    // Read when the Payload config is loaded.
    process.env.SIGNUP_RATE_LIMIT = '1000'
    ;({ close, payload } = await realPayload('signup130'))
    api = restApi(payload)
  }, 180_000)
  afterAll(() => close?.(), 60_000)
  beforeEach(() => void vi.stubEnv('SIGNUP', 'invitation'))
  afterEach(() => void vi.unstubAllEnvs())

  test("nobody makes the first account of an empty site through Payload's own endpoint", async () => {
    expect(await accounts()).toBe(0)

    const answer = await api.call('POST', 'users/first-register', null, someone('first'))

    expect(answer.status).toBe(403)
    expect(await accounts()).toBe(0)
  })

  test.each(['visitor', 'learner', 'editor', 'suspended admin'] as const)('a %s makes none', async (who) => {
    let as: ApiAccount | null = null
    if (who === 'suspended admin') {
      as = await api.account(`by-${who}`, 'admin')
      await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id: as.id, overrideAccess: true })
    } else if (who !== 'visitor') as = await api.account(`by-${who}`, who)
    const before = await accounts()
    const data = someone(`made-by-${who.replace(' ', '-')}`)
    const user = as ? { ...(await payload.findByID({ collection: 'users', id: as.id })), collection: 'users' as const } : undefined

    const answers = [
      await api.call('POST', 'users', as, data),
      await api.call('POST', 'users', as, { ...data, accountStatus: 'active', role: 'admin' }),
      await api.call('POST', 'users/first-register', as, data),
    ]
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403])
    // Accounts can't be duplicated at all.
    if (as) expect((await api.call('POST', `users/${as.id}/duplicate`, as, { email: data.email })).status).toBe(404)

    // GraphQL and the site's own code end in the same operation. No context of a request marks it as the seed's.
    for (const payloadAPI of ['GraphQL', 'local', 'REST'] as const) {
      for (const overrideAccess of [false, true]) {
        await expect(
          payload.create({ collection: 'users', data: data as never, overrideAccess, req: { payloadAPI, user } as never }),
        ).rejects.toMatchObject({ status: 403 })
      }
    }
    expect(await accounts()).toBe(before)
  })

  test('an admin makes one', async () => {
    const admin = await api.account('inviting-admin', 'admin')

    expect((await api.call('POST', 'users', admin, someone('invited'))).status).toBe(201)
  })

  test('a site for members only takes no sign-ups either', async () => {
    vi.stubEnv('SIGNUP', '')
    vi.stubEnv('MEMBERS_ONLY', 'true')

    await expect(
      payload.create({ collection: 'users', data: someone('reader') as never, overrideAccess: false }),
    ).rejects.toMatchObject({ status: 403 })
  })

  test('without the setting everybody signs up as before', async () => {
    vi.stubEnv('SIGNUP', '')

    expect((await api.call('POST', 'users', null, someone('open'))).status).toBe(201)
  })
})
