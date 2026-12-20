// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const { redirect } = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
}))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('@/features/auth/session.server', () => ({ getSession: async () => ({ user: { id: 1 } }) }))
vi.mock('@/features/design/rollout.server', () => ({ newDesign: async () => true }))
vi.mock('@/features/home/personal-home.server', () => ({ personalHomeForSession: async () => null }))
vi.mock('@/features/home/service', () => ({ HomeService: class {} }))
vi.mock('@/features/account/account-deleted-notice', () => ({ AccountDeletedNotice: () => null }))
vi.mock('@/features/home/home-page-content', () => ({ HomePageContent: () => null }))
vi.mock('@/features/home/personal-home-content', () => ({ PersonalHomeContent: () => null }))
vi.mock('@/features/home/public-start-content', () => ({ PublicStartContent: () => null }))

import HomePage from '../../../app/(frontend)/[locale]/(home)/page'

describe('the Home of a session that ends while it is built (#184)', () => {
  it('shows the sign-in, not an empty page', async () => {
    const page = HomePage({ params: Promise.resolve({ locale: 'bn' }), searchParams: Promise.resolve({}) })
    await expect(page).rejects.toThrow('redirect:/bn/login')
  })
})
