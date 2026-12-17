// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

const { clearAuthCookie, deleteOwnAccount, getSession } = vi.hoisted(() => ({
  clearAuthCookie: vi.fn(),
  deleteOwnAccount: vi.fn(),
  getSession: vi.fn(),
}))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7' }) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`)
  },
}))
vi.mock('@/features/auth/cookies.server', () => ({ clearAuthCookie }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({
  AccountService: class {
    deleteOwnAccount = deleteOwnAccount
  },
}))

import { deleteAccount } from './actions'

const user = { email: 'learner@example.com', id: 7 }

function submit(fields: Record<string, string>) {
  const form = new FormData()
  for (const [name, value] of Object.entries({ confirm: 'on', locale: 'bn', password: 'secret-password', ...fields })) form.set(name, value)
  return deleteAccount({ status: 'idle' }, form)
}

beforeEach(() => {
  clearAuthCookie.mockReset()
  deleteOwnAccount.mockReset().mockResolvedValue({ kind: 'deleted' })
  getSession.mockReset().mockResolvedValue({ profile: null, user })
})

test('deletes the account of the session, whatever else the form says', async () => {
  await expect(submit({ email: 'other@example.com', id: '8', userId: '8' })).rejects.toThrow('redirect to /bn?account=deleted')

  expect(deleteOwnAccount).toHaveBeenCalledExactlyOnceWith(user, 'secret-password', expect.any(Headers))
  expect(clearAuthCookie).toHaveBeenCalledOnce()
})

test('says who asks, for the limit of failed sign-ins', async () => {
  deleteOwnAccount.mockResolvedValueOnce({ kind: 'rate-limited' })

  expect(await submit({})).toEqual({ status: 'rate-limited' })
  expect(deleteOwnAccount.mock.calls[0][2].get('x-forwarded-for')).toBe('203.0.113.7')
})

test('sends a visitor to the login page', async () => {
  getSession.mockResolvedValue(null)

  await expect(submit({})).rejects.toThrow('redirect to /bn/login')
  expect(deleteOwnAccount).not.toHaveBeenCalled()
})

test('asks for the tick before it checks the password', async () => {
  expect(await submit({ confirm: '' })).toEqual({ status: 'unconfirmed' })
  expect(deleteOwnAccount).not.toHaveBeenCalled()
})

test('keeps the learner signed in when the account is still there', async () => {
  deleteOwnAccount.mockResolvedValueOnce({ kind: 'wrong-password' })
  expect(await submit({})).toEqual({ status: 'wrong-password' })

  vi.spyOn(console, 'error').mockImplementation(() => {})
  deleteOwnAccount.mockRejectedValueOnce(new Error('connection lost'))
  expect(await submit({})).toEqual({ status: 'failed' })
  expect(clearAuthCookie).not.toHaveBeenCalled()
})

test('says so on the sign-in page of a site for members only, where they can open nothing else', async () => {
  vi.stubEnv('MEMBERS_ONLY', 'true')
  try {
    await expect(submit({})).rejects.toThrow('redirect to /bn/login?account=deleted')
  } finally {
    vi.unstubAllEnvs()
  }
})
