// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../app/(frontend)/[locale]/session/route'

const { extend, setAuthCookie } = vi.hoisted(() => ({ extend: vi.fn(), setAuthCookie: vi.fn() }))
vi.mock('./session-keeper', () => ({ SessionKeeper: class { extend = extend } }))
vi.mock('./cookies.server', () => ({ setAuthCookie }))
vi.mock('@/lib/payload', () => ({ getPayloadClient: vi.fn() }))

/** What a signed-in page asks once its token is a day old (#166). */
const ask = async (type = 'application/json') => {
  const response = await POST(new Request('http://localhost/en/session', { body: '{}', headers: { 'content-type': type, cookie: 'payload-token=t' }, method: 'POST' }))
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}

beforeEach(() => {
  extend.mockReset()
  setAuthCookie.mockReset()
})

test('a renewed session goes into the cookie', async () => {
  extend.mockResolvedValue({ token: 'renewed-token' })
  expect(await ask()).toEqual({ body: { kind: 'renewed' }, caches: 'private, no-store', status: 200 })
  expect(setAuthCookie).toHaveBeenCalledWith('renewed-token')
})

test('a session that is not due, or none, leaves the cookie as it is', async () => {
  extend.mockResolvedValue(null)
  expect(await ask()).toEqual({ body: { kind: 'kept' }, caches: 'private, no-store', status: 200 })
  expect(setAuthCookie).not.toHaveBeenCalled()
})

test('only JSON is taken, which a form on another site cannot send', async () => {
  expect((await ask('application/x-www-form-urlencoded')).status).toBe(415)
  expect(extend).not.toHaveBeenCalled()
})

test('a failure says only its kind', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  extend.mockRejectedValue(Object.assign(new Error('the token t of the learner'), { name: 'DatabaseError' }))
  expect(await ask()).toEqual({ body: { kind: 'failed' }, caches: 'private, no-store', status: 500 })
  expect(String(logged.mock.calls[0])).not.toContain('token t')
})
