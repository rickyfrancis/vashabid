// @vitest-environment node
import path from 'node:path'

import { beforeEach, expect, test, vi } from 'vitest'

const { ai, getSession } = vi.hoisted(() => ({
  ai: { consent: vi.fn(), hasConsent: vi.fn() },
  getSession: vi.fn(),
}))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/lib/ai', () => ({ ai: () => ai }))
vi.mock('@/features/learning-options/learning-setup.server', () => ({ getBatchNumbers: async () => [], getLearningSetup: async () => ({}) }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))

const user = { accountStatus: 'active', features: [], id: 7, role: 'learner', uiLocale: 'en' }
/** What the page gives the form: whether there is an agreement to withdraw. */
const agreesToAi = async () => {
  const { default: SettingsPage } = await import(/* @vite-ignore */ path.resolve('app/(frontend)/[locale]/settings/page.tsx'))
  const page = await SettingsPage({ params: Promise.resolve({ locale: 'en' }) })
  return page.props.agreesToAi
}

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
  // As when the site has no provider any more, or another one, or AI is switched off for the account.
  ai.consent.mockResolvedValue({ kind: 'not-available' })
})

test('lets any agreement there still is be withdrawn, whatever provider it was for', async () => {
  ai.hasConsent.mockResolvedValue(true)
  expect(await agreesToAi()).toBe(true)
  expect(ai.hasConsent).toHaveBeenCalledWith(user)
  ai.hasConsent.mockResolvedValue(false)
  expect(await agreesToAi()).toBe(false)
  // The first call loads the page's modules: on a busy machine that alone took longer than the default 5 s.
}, 60_000)

test('asks nothing for a visitor', async () => {
  getSession.mockResolvedValue(null)
  expect(await agreesToAi()).toBe(false)
  expect(ai.hasConsent).not.toHaveBeenCalled()
})
