// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

const { clearAuthCookie, deleteOwnAccount, getSession } = vi.hoisted(() => ({
  clearAuthCookie: vi.fn(),
  deleteOwnAccount: vi.fn(),
  getSession: vi.fn(),
}))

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

  expect(deleteOwnAccount).toHaveBeenCalledExactlyOnceWith(user, 'secret-password')
  expect(clearAuthCookie).toHaveBeenCalledOnce()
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
