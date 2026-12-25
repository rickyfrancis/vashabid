// @vitest-environment node
import { expect, test, vi } from 'vitest'

const { getSession, redirect } = vi.hoisted(() => ({ getSession: vi.fn(), redirect: vi.fn(() => { throw new Error('redirected') }) }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/features/design/rollout.server', () => ({ newDesign: vi.fn() }))
vi.mock('@/features/auth/auth-page-content', () => ({ AuthPageContent: () => null }))
vi.mock('@/features/account-flows/pages', () => ({ SignInPage: () => null }))

import SignupPage from '../../../app/(frontend)/[locale]/signup/page'

test('somebody signed in who opens sign-up is led to their start page (#213)', async () => {
  getSession.mockResolvedValue({ user: { accountStatus: 'active', exams: ['lid'], startPage: 'lid' } })

  await expect(SignupPage({ params: Promise.resolve({ locale: 'bn' }) })).rejects.toThrow('redirected')
  expect(redirect).toHaveBeenCalledWith('/bn/exams/lid')
})
