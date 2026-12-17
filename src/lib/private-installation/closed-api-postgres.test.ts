// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

/** The API of a site for members only (#130): it serves the same content as the pages, so it asks for a session too. */
describe.skipIf(!process.env.DATABASE_URL)('the API of a site for members only (real Postgres)', () => {
  let close: () => Promise<void>
  let payload: Payload
  let api: ReturnType<typeof restApi>
  const accounts = {} as Record<'admin' | 'editor' | 'learner', ApiAccount>

  beforeAll(async () => {
    process.env.API_RATE_LIMIT = '1000'
    ;({ close, payload } = await realPayload('api130'))
    api = restApi(payload)
    for (const role of ['admin', 'editor', 'learner'] as const) accounts[role] = await api.account(`api-${role}`, role)
    await payload.create({
      collection: 'words',
      data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: 'beach' }] }, headword: 'der Strand', lemma: 'Strand', slug: 'strand', wordType: 'noun' } as never,
      overrideAccess: true,
    })
  }, 180_000)
  afterAll(() => close?.(), 60_000)
  beforeEach(() => void vi.stubEnv('MEMBERS_ONLY', 'true'))
  afterEach(() => void vi.unstubAllEnvs())

  test.each([
    ['GET', 'words'],
    ['GET', 'words?where[slug][equals]=strand'],
    ['GET', 'words/1'],
    ['GET', 'words/count'],
    ['GET', 'globals/outside-links'],
    ['GET', 'access'],
    ['GET', 'users'],
    ['GET', 'media'],
    ['POST', 'feedback'],
    ['POST', 'words'],
    ['PATCH', 'words/1'],
    ['DELETE', 'words/1'],
    ['POST', 'users'],
    ['POST', 'users/login/x'],
    ['GET', 'users/login'],
    ['POST', 'words/login'],
    ['OPTIONS', 'words'],
    ['GET', 'no-such-thing'],
  ] as const)('refuses a visitor: %s /api/%s', async (method, route) => {
    const answer = await api.call(method, route, null, method === 'POST' || method === 'PATCH' ? {} : undefined)

    expect(answer.status).toBe(401)
    expect(answer.body).toEqual({ errors: [{ message: 'Sign in first.' }] })
    expect(answer.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  })

  test('takes a method in a header for what it is', async () => {
    const answer = await api.call('POST', 'users/login', null, undefined, {
      body: 'limit=1',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-http-method-override': 'GET', 'x-payload-http-method-override': 'GET' },
    })

    expect(answer.status).toBeGreaterThanOrEqual(400)
    expect(answer.body.docs).toBeUndefined()
  })

  test('serves members as before, and tells search engines not to list it', async () => {
    for (const account of Object.values(accounts)) {
      const answer = await api.call('GET', 'words', account)
      expect([answer.status, answer.body.totalDocs]).toEqual([200, 1])
      expect(answer.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    }
  })

  test('counts an ended session and a suspended account as a visitor', async () => {
    const ended = await api.account('api-ended', 'learner')
    const suspended = await api.account('api-suspended', 'learner')
    await payload.update({ collection: 'users', data: { password: 'another-long-password' }, id: ended.id, overrideAccess: true })
    await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id: suspended.id, overrideAccess: true })

    expect((await api.call('GET', 'words', ended)).status).toBe(401)
    expect((await api.call('GET', 'words', suspended)).status).toBe(401)
    expect((await api.call('GET', 'words', { ...ended, token: `${ended.token}x` })).status).toBe(401)
  })

  test('lets a visitor sign in to the admin area', async () => {
    const login = await api.call('POST', 'users/login', null, { email: accounts.editor.email, password: 'a-long-enough-password' })
    expect([login.status, typeof login.body.token]).toEqual([200, 'string'])

    expect((await api.call('GET', 'users/me', null)).body.user).toBeNull()
    // Without email settings it has nothing to send.
    expect((await api.call('POST', 'users/forgot-password', null, { email: 'nobody@example.com' })).status).toBe(503)
  })

  test('serves uploaded images to everybody', async () => {
    expect((await api.call('GET', 'media/file/no-such.png', null)).status).not.toBe(401)
  })

  test('serves visitors without the setting', async () => {
    vi.stubEnv('MEMBERS_ONLY', '')

    const answer = await api.call('GET', 'words', null)
    expect([answer.status, answer.body.totalDocs, answer.headers.has('x-robots-tag')]).toEqual([200, 1, false])
  })
})
