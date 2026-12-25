// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { calls, clearAuthCookie, getSession, isOnboarded, landingPage, login, logout, service, setAuthCookie, tasks } = vi.hoisted(() => ({
  calls: [] as unknown[][],
  clearAuthCookie: vi.fn(),
  isOnboarded: vi.fn(),
  landingPage: vi.fn(),
  login: vi.fn(),
  setAuthCookie: vi.fn(),
  getSession: vi.fn(),
  logout: vi.fn(),
  service: { acceptInvitation: vi.fn(), confirmAddress: vi.fn(), resetPassword: vi.fn() },
  tasks: [] as (() => Promise<void>)[],
}))

vi.mock('next/server', () => ({ after: (task: () => Promise<void>) => void tasks.push(task) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'evil.example.org', 'x-forwarded-for': '203.0.113.7' }) }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`)
  },
}))
vi.mock('@/features/auth/cookies.server', () => ({ clearAuthCookie, setAuthCookie }))
vi.mock('@/features/exams/start-page', () => ({ landingPage }))
vi.mock('@/features/auth/onboarded.server', () => ({ isOnboarded }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/features/auth/service', () => ({ AuthService: class { login = login; logout = logout } }))
vi.mock('./service', () => {
  const sends = (name: string) =>
    async (...args: unknown[]) => void calls.push([name, ...args])
  return {
    AccountLinkService: class {
      acceptInvitation = service.acceptInvitation
      confirmAddress = service.confirmAddress
      requestConfirmation = sends('requestConfirmation')
      requestPasswordReset = sends('requestPasswordReset')
      resetPassword = service.resetPassword
      sendPasswordChanged = sends('sendPasswordChanged')
    },
  }
})

import { resolveClientKey } from '@/lib/rate-limit'
import { acceptInvitation, confirmAddress, requestPasswordReset, sendConfirmationAgain, setNewPassword } from './actions'
import { emailEnv } from './test-support/env'

const visitor = resolveClientKey(new Headers({ 'x-forwarded-for': '203.0.113.7' }))
const account = { email: 'learner@example.com', uiLocale: 'bn' }

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [name, value] of Object.entries({ locale: 'bn', ...fields })) data.set(name, value)
  return data
}

beforeEach(() => {
  calls.splice(0)
  tasks.splice(0)
  clearAuthCookie.mockReset()
  logout.mockReset()
  login.mockReset().mockResolvedValue({ kind: 'success', token: 'new-session', user: { id: 7 } })
  setAuthCookie.mockReset()
  isOnboarded.mockReset().mockResolvedValue(true)
  landingPage.mockReset().mockReturnValue('/bn')
  getSession.mockReset().mockResolvedValue(null)
  service.acceptInvitation.mockReset().mockResolvedValue({ account, kind: 'accepted' })
  service.confirmAddress.mockReset().mockResolvedValue({ kind: 'confirmed' })
  service.resetPassword.mockReset().mockResolvedValue({ account, kind: 'reset' })
  for (const [name, value] of Object.entries(emailEnv(2525))) vi.stubEnv(name, value)
  return () => vi.unstubAllEnvs()
})

describe('asking for a new password', () => {
  test('is answered before anybody looks for an account', async () => {
    expect(await requestPasswordReset({ status: 'idle' }, form({ email: ' Learner@Example.com' }))).toEqual({
      email: 'learner@example.com',
      status: 'sent',
    })
    expect(calls).toEqual([])

    for (const task of tasks) await task()
    expect(calls).toEqual([['requestPasswordReset', 'learner@example.com', visitor]])
  })

  test('needs something that can be an address', async () => {
    expect(await requestPasswordReset({ status: 'idle' }, form({ email: 'learner' }))).toEqual({ email: 'learner', status: 'invalid' })
    expect(tasks).toEqual([])
  })
})

describe('setting a new password', () => {
  const submit = () => setNewPassword({ status: 'idle' }, form({ password: 'another-long-password', token: 'the-token' }))

  test('tells the account afterwards', async () => {
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn')

    expect(service.resetPassword).toHaveBeenCalledExactlyOnceWith('the-token', 'another-long-password')
    expect(calls).toEqual([])
    for (const task of tasks) await task()
    expect(calls).toEqual([['sendPasswordChanged', account]])
  })

  test.each([
    [{ kind: 'dead-link' }, { status: 'dead-link' }],
    [{ error: 'errorPasswordTooShort', kind: 'invalid' }, { error: 'errorPasswordTooShort', status: 'invalid' }],
  ])('says why it was not set: %o', async (result, state) => {
    service.resetPassword.mockResolvedValue(result)

    expect(await submit()).toEqual(state)
    expect(tasks).toEqual([])
    expect(clearAuthCookie).not.toHaveBeenCalled()
  })

  test('says that it failed, and names nobody in the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    service.resetPassword.mockRejectedValue(new Error('Failed query … learner@example.com'))

    expect(await submit()).toEqual({ status: 'failed' })
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/example\.com|the-token/)
  })
})

describe.each([
  ['a new password', setNewPassword, () => service.resetPassword],
  ['an invitation', acceptInvitation, () => service.acceptInvitation],
] as const)('%s set with a link', (_what, action, work) => {
  const submit = () => action({ status: 'idle' }, form({ password: 'another-long-password', token: 'the-token' }))

  test("ends the session of this browser, somebody else's too", async () => {
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn')

    expect(logout).toHaveBeenCalledExactlyOnceWith(expect.any(Headers))
    expect(clearAuthCookie).toHaveBeenCalledOnce()
    expect(work().mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0])
  })

  test('signs the account in as a sign-in does, and leads to its home', async () => {
    landingPage.mockReturnValue('/bn/exams/dtz-b1')

    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn/exams/dtz-b1')

    expect(login).toHaveBeenCalledExactlyOnceWith({ email: 'learner@example.com', password: 'another-long-password' }, expect.any(Headers))
    expect(setAuthCookie).toHaveBeenCalledExactlyOnceWith('new-session')
    expect(landingPage).toHaveBeenCalledWith({ id: 7 }, 'bn')
    // The old session of this browser ends first, then the new one starts.
    expect(logout.mock.invocationCallOrder[0]).toBeLessThan(login.mock.invocationCallOrder[0])
    expect(clearAuthCookie.mock.invocationCallOrder[0]).toBeLessThan(setAuthCookie.mock.invocationCallOrder[0])
  })

  test('falls back to the page without the token when the sign-in does not take (locked, suspended)', async () => {
    login.mockResolvedValue({ kind: 'invalid-credentials' })

    await expect(submit()).rejects.toHaveProperty('message', `redirect to /bn/${_what === 'an invitation' ? 'invitation' : 'reset-password'}?done=1`)
    expect(setAuthCookie).not.toHaveBeenCalled()
  })

  const toTheForm = `redirect to /bn/${_what === 'an invitation' ? 'invitation' : 'reset-password'}?done=1`

  test.each([
    ['says the account may not sign in', () => login.mockResolvedValue({ kind: 'rate-limited' })],
    ['gives no token', () => login.mockResolvedValue({ kind: 'success', token: '', user: { id: 7 } })],
    ['fails', () => login.mockRejectedValue(new Error('connection lost for learner@example.com'))],
  ])('falls back, without a cookie, when the sign-in %s', async (_why, arrange) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    arrange()

    await expect(submit()).rejects.toHaveProperty('message', toTheForm)
    expect(setAuthCookie).not.toHaveBeenCalled()
    expect(JSON.stringify(log.mock.calls)).not.toContain('example.com')
  })

  test('leads to the start page when the home cannot be looked up, the account signed in (#170)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    landingPage.mockImplementation(() => {
      throw new Error('connection lost for learner@example.com')
    })
    isOnboarded.mockResolvedValue(true)

    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn')
    expect(setAuthCookie).toHaveBeenCalledOnce()
    expect(JSON.stringify(log.mock.calls)).not.toContain('example.com')
  })

  test('leaves the session alone when the link does not work', async () => {
    work().mockResolvedValue({ kind: 'dead-link' })

    expect(await submit()).toEqual({ status: 'dead-link' })
    expect([logout, clearAuthCookie].map((called) => called.mock.calls.length)).toEqual([0, 0])
  })

  test('is set, and the browser signed out, also when the old session could not be ended', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    logout.mockRejectedValue(new Error('connection lost for learner@example.com'))

    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn')
    expect(clearAuthCookie).toHaveBeenCalledOnce()
    expect(JSON.stringify(log.mock.calls)).not.toContain('example.com')
  })
})

describe('confirming an address', () => {
  const submit = () => confirmAddress({ status: 'idle' }, form({ token: 'the-token' }))

  test('ends on a page without the token', async () => {
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn/confirm-address?done=1')
    expect(service.confirmAddress).toHaveBeenCalledExactlyOnceWith('the-token')
  })

  test('says that the link is dead or that it failed', async () => {
    service.confirmAddress.mockResolvedValue({ kind: 'dead-link' })
    expect(await submit()).toEqual({ status: 'dead-link' })

    vi.spyOn(console, 'error').mockImplementation(() => {})
    service.confirmAddress.mockRejectedValue(new Error('connection lost'))
    expect(await submit()).toEqual({ status: 'failed' })
  })

  test('is asked for again for the account of the session only, after the answer', async () => {
    getSession.mockResolvedValue({ profile: null, user: { email: 'learner@example.com', id: 7 } })

    expect(await sendConfirmationAgain()).toEqual({ status: 'sent' })
    expect(calls).toEqual([])
    for (const task of tasks) await task()
    expect(calls).toEqual([['requestConfirmation', 'learner@example.com', visitor]])
  })

  test('is answered alike without a session', async () => {
    expect(await sendConfirmationAgain()).toEqual({ status: 'sent' })
    expect(tasks).toEqual([])
  })
})

test('without email settings there is nothing to ask for', async () => {
  for (const name of Object.keys(emailEnv(0))) vi.stubEnv(name, '')

  await expect(requestPasswordReset({ status: 'idle' }, form({ email: 'learner@example.com' }))).rejects.toThrow('not found')
  await expect(sendConfirmationAgain()).rejects.toThrow('not found')
  expect(tasks).toEqual([])
})

describe('accepting an invitation', () => {
  const submit = () => acceptInvitation({ status: 'idle' }, form({ password: 'another-long-password', token: 'the-token' }))

  test('leads an account that has not said what it learns yet to the onboarding, else to its home (#170)', async () => {
    isOnboarded.mockResolvedValue(false)
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn/onboarding')
    expect(isOnboarded).toHaveBeenCalledWith(7)

    isOnboarded.mockResolvedValue(true)
    landingPage.mockReturnValue('/bn/exams/dtz-b1')
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn/exams/dtz-b1')
  })

  test('a new password leads to the home, onboarding or not (#170)', async () => {
    isOnboarded.mockResolvedValue(false)
    await expect(setNewPassword({ status: 'idle' }, form({ password: 'another-long-password', token: 'the-token' }))).rejects.toHaveProperty('message', 'redirect to /bn')
  })

  test('sends no other email', async () => {
    await expect(submit()).rejects.toHaveProperty('message', 'redirect to /bn')

    expect(service.acceptInvitation).toHaveBeenCalledExactlyOnceWith('the-token', 'another-long-password')
    expect(tasks).toEqual([])
  })

  test('says why not, and names nobody in the log', async () => {
    service.acceptInvitation.mockResolvedValue({ kind: 'dead-link' })
    expect(await submit()).toEqual({ status: 'dead-link' })
    service.acceptInvitation.mockResolvedValue({ error: 'errorPasswordTooShort', kind: 'invalid' })
    expect(await submit()).toEqual({ error: 'errorPasswordTooShort', status: 'invalid' })

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    service.acceptInvitation.mockRejectedValue(new Error('Failed query … learner@example.com the-token'))
    expect(await submit()).toEqual({ status: 'failed' })
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/example\.com|the-token/)
  })
})
