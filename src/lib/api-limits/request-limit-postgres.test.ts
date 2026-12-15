// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { type ApiAccount, type ApiExtras, restApi } from '@/test/rest-api'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'

/**
 * How many API requests a visitor may send, through the API's own route file and on a real Postgres. Every test has
 * clients of its own. Runs where a database server is configured.
 */
const url = process.env.DATABASE_URL

const LIMIT = 4
const WINDOW_SECONDS = 600

describe.skipIf(!url)('how many API requests a client may send (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount
  let editor: ApiAccount
  let learner: ApiAccount
  let clients = 0

  /** A client of its own: every request comes from the same new address. */
  function client() {
    clients += 1
    const address = { 'x-forwarded-for': `203.0.113.${clients}` }
    return (
      as: ApiAccount | null = null,
      route = 'topic-tags?limit=1&depth=0',
      method: Parameters<typeof api.call>[0] = 'GET',
      { headers, ...extras }: ApiExtras = {},
    ) => api.call(method, route, as, undefined, { ...extras, headers: { ...address, ...headers } })
  }

  async function useUp(send: ReturnType<typeof client>, as: ApiAccount | null = null) {
    for (let sent = 0; sent < LIMIT; sent += 1) expect((await send(as)).status).toBe(200)
  }

  beforeAll(async () => {
    vi.stubEnv('API_RATE_LIMIT', String(LIMIT))
    vi.stubEnv('API_RATE_LIMIT_WINDOW_MS', String(WINDOW_SECONDS * 1000))
    ;({ close, payload } = await realPayload('requests105'))
    api = restApi(payload)
    admin = await api.account('admin', 'admin')
    editor = await api.account('editor', 'editor')
    learner = await api.account('learner', 'learner')
  }, 120_000)

  afterAll(async () => {
    vi.unstubAllEnvs()
    await close?.()
  }, 60_000)

  test('a visitor who sends more than allowed is told when to come back', async () => {
    const send = client()
    await useUp(send)
    const { body, headers, status } = await send()
    const wait = Number(headers.get('Retry-After'))

    expect(status).toBe(429)
    expect(wait).toBeGreaterThan(WINDOW_SECONDS - 60)
    expect(wait).toBeLessThanOrEqual(WINDOW_SECONDS)
    // The form of the sign-up limit's answer.
    expect(body).toEqual({
      errors: [
        { data: { retryAfterSeconds: wait }, message: 'Too many requests. Please try again later.', name: 'APIError' },
      ],
    })
  })

  test('another visitor is still answered', async () => {
    const [send, sendAsOther] = [client(), client()]
    await useUp(send)

    expect((await send()).status).toBe(429)
    expect((await sendAsOther()).status).toBe(200)
  })

  test('what the visitor claims about the address does not make them another one', async () => {
    const send = client()
    await useUp(send)
    const address = `198.51.100.1, 203.0.113.${clients}`

    expect((await send(null, undefined, 'GET', { headers: { 'x-forwarded-for': address } })).status).toBe(429)
  })

  test.each([
    ['GET', 'topic-tags/count'],
    ['GET', 'users/me'],
    ['GET', 'globals/gender-images'],
    ['GET', 'access'],
    ['GET', 'og'],
    ['GET', 'no-such-thing'],
    ['GET', 'media'],
    ['OPTIONS', 'topic-tags'],
    ['PATCH', 'topic-tags/1'],
    ['PUT', 'topic-tags/1'],
    ['DELETE', 'topic-tags/1'],
    ['POST', 'users/login'],
    ['POST', 'media/file/field.png'],
  ] as const)('%s %s is refused above the limit too', async (method, route) => {
    const send = client()
    await useUp(send)

    expect((await send(null, route, method)).status).toBe(429)
  })

  test('every kind of request counts', async () => {
    const send = client()
    await send(null, 'users/me')
    await send(null, 'no-such-thing')
    await send(null, 'topic-tags/1', 'DELETE')
    await send(null, 'topic-tags', 'POST', {
      body: 'limit=1',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Payload-HTTP-Method-Override': 'GET' },
    })

    expect((await send()).status).toBe(429)
  })

  test('a signed-in learner is counted, together with the visitors at the same address', async () => {
    const send = client()
    await useUp(send, learner)

    expect((await send(learner)).status).toBe(429)
    expect((await send()).status).toBe(429)
  })

  test('signed-in editors and admins are not counted', async () => {
    const send = client()
    for (const account of [editor, admin]) {
      for (let sent = 0; sent < LIMIT * 2; sent += 1) expect((await send(account)).status).toBe(200)
    }

    // Nor do their requests use up what a visitor at the same address has.
    await useUp(send)
    expect((await send()).status).toBe(429)
    expect((await send(admin)).status).toBe(200)
  })

  test('a session that is not valid, or of a suspended editor, is a visitor’s', async () => {
    const suspended = await api.account('suspended', 'editor')
    await payload.update({ collection: 'users', data: { accountStatus: 'suspended' }, id: suspended.id, overrideAccess: true })

    for (const account of [{ ...admin, token: `${admin.token}x` }, suspended]) {
      const send = client()
      for (let sent = 0; sent < LIMIT; sent += 1) expect((await send(account)).status).not.toBe(429)
      expect((await send(account)).status).toBe(429)
    }
  })

  test('uploaded images are not counted, and still load above the limit', async () => {
    const send = client()
    // There is no such image: what matters is that the images' own route answers.
    for (let sent = 0; sent < LIMIT * 2; sent += 1) {
      expect((await send(null, 'media/file/field.png')).status).not.toBe(429)
    }
    await useUp(send)

    expect((await send()).status).toBe(429)
    expect((await send(null, 'media/file/field.png')).status).not.toBe(429)
  })
})
