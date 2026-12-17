// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

/**
 * The server can load a module more than once: Payload's config comes in by the instrumentation, the API and the pages,
 * each with copies of its own. Whatever counts for everybody has to count in one place all the same (#133).
 */

let client = 0
/** A visitor nobody has counted yet. */
let headers: Headers
beforeEach(() => {
  headers = new Headers({ 'x-forwarded-for': `203.0.113.${(client += 1)}` })
})

async function twice<T>(load: () => Promise<T>): Promise<[T, T]> {
  vi.resetModules()
  const first = await load()
  vi.resetModules()
  const second = await load()
  expect(second).not.toBe(first)
  return [first, second]
}

test('what is made once is the same in every copy of the module, and each name has its own', async () => {
  const [one, other] = await twice(() => import('./once-per-process'))
  const made = one.oncePerProcess('test-a', () => ({}))
  expect(other.oncePerProcess('test-a', () => ({}))).toBe(made)
  expect(other.oncePerProcess('test-b', () => ({}))).not.toBe(made)
  // Also when it is nothing, and it is made again after a failure.
  const make = vi.fn(() => undefined)
  one.oncePerProcess('test-c', make)
  other.oncePerProcess('test-c', make)
  expect(make).toHaveBeenCalledTimes(1)
  expect(() => one.oncePerProcess('test-d', () => { throw new Error('no') })).toThrow('no')
  expect(other.oncePerProcess('test-d', () => 'made')).toBe('made')
})

describe('two copies count together', () => {
  /** Asks both in turn until one refuses; answers how often it went well. */
  async function allowed(ask: [() => unknown, () => unknown]) {
    for (let count = 0; count < 200; count++) {
      try {
        await ask[count % 2]()
      } catch (error) {
        expect((error as Error).message).toMatch(/Too many/)
        return count
      }
    }
    return Infinity
  }
  const visitor = () => ({ headers, payloadAPI: 'REST', user: null })

  test('sign-ups', async () => {
    const copies = await twice(() => import('../../../collections/hooks/users'))
    const { SIGNUP_RATE_LIMIT } = await import('../../features/auth/constants')
    const ask = copies.map((copy) => () => copy.enforceSignupRateLimit({ args: {}, operation: 'create', req: visitor() } as never))
    expect(await allowed(ask as never)).toBe(SIGNUP_RATE_LIMIT)
  })

  test('reports', async () => {
    const copies = await twice(() => import('../../../collections/hooks/feedback'))
    const { FEEDBACK_RATE_LIMIT } = await import('../../features/feedback/constants')
    const ask = copies.map((copy) => () => copy.enforceFeedbackRateLimit({ args: {}, operation: 'create', req: visitor() } as never))
    expect(await allowed(ask as never)).toBe(FEEDBACK_RATE_LIMIT)
  })

  test('failed sign-ins', async () => {
    const copies = await twice(() => import('../../../collections/hooks/login-limit'))
    const { LOGIN_RATE_LIMIT } = await import('../../features/auth/constants')
    const ask = copies.map((copy) => () => copy.limitFailedLogins({ args: {}, operation: 'login', req: visitor() } as never))
    expect(await allowed(ask as never)).toBe(LOGIN_RATE_LIMIT)
  })

  test('API requests', async () => {
    const copies = await twice(() => import('../api-limits/request-limit'))
    const { API_RATE_LIMIT } = await import('../api-limits/limits')
    // Without a config nobody is an editor.
    const limits = copies.map((copy) => copy.createRequestLimit({} as never))
    let passed = 0
    while (passed < 10_000 && (await limits[passed % 2](new Request('https://learn.example.com/api/words', { headers }), ['words'])) === null) passed++
    expect(passed).toBe(API_RATE_LIMIT)
  })

  test('emails', async () => {
    const copies = await twice(() => import('../../features/account-links/service'))
    const find = vi.fn(async () => ({ docs: [] }))
    const services = copies.map((copy) => new copy.AccountLinkService((async () => ({ find })) as never, () => null))
    for (let count = 0; count < 30; count++) await services[count % 2].requestPasswordReset('anna@example.com', `visitor-${client}`)
    // Ten requests an hour from one visitor.
    expect(find).toHaveBeenCalledTimes(10)
  })
})

test('two copies delete accounts one after the other', async () => {
  const copies = await twice(() => import('../../features/account/service'))
  let end: (reason: Error) => void = () => {}
  const first = vi.fn(() => new Promise<never>((_, reject) => (end = reject)))
  const second = vi.fn(() => Promise.reject(new Error('second')))
  const account = { email: 'anna@example.com', id: 1 }
  const deletions = [first, second].map((getPayload, index) => new copies[index].AccountService(getPayload as never).deleteOwnAccount(account, 'a-password'))
  const results = Promise.allSettled(deletions)
  await vi.waitFor(() => expect(first).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(second).not.toHaveBeenCalled()
  end(new Error('first'))
  await results
  expect(second).toHaveBeenCalled()
})

test('two copies take one voice sample at a time from an account', async () => {
  const copies = await twice(() => import('../../features/voice-samples/audio-route'))
  const learner = { admin: false, id: 7, mayRecord: true }
  let end = () => {}
  const upload = () =>
    Object.assign(new Request('https://learn.example.com/a?size=1', { body: 'x', headers: { 'content-type': 'application/octet-stream' }, method: 'POST' }), {
      arrayBuffer: () => new Promise<ArrayBuffer>((resolve) => (end = () => resolve(new ArrayBuffer(0)))),
    })
  const first = copies[0].receiveSample(upload(), learner, {} as never)
  const blocked = copies[1].receiveSample(upload(), learner, {} as never)
  const status = await Promise.race([blocked.then((answer) => answer.status), new Promise((resolve) => setTimeout(() => resolve('taken'), 50))])
  expect(status).toBe(429)
  end()
  expect((await first).status).toBe(400)
})
