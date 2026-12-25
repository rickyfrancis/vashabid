// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const { forgetDesign, getSession, service } = vi.hoisted(() => ({ forgetDesign: vi.fn(), getSession: vi.fn(), service: { introduce: vi.fn(), login: vi.fn(), logout: vi.fn(), signup: vi.fn() } }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`)
  },
}))
vi.mock('@/features/design/forget.server', () => ({ forgetDesignOfThisBrowser: forgetDesign }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/features/account-links/service', () => ({ AccountLinkService: class {} }))
vi.mock('@/features/learning-options/learning-setup.server', () => ({ writeLearningSetupCookie: vi.fn() }))
vi.mock('./cookies.server', () => ({ clearAuthCookie: vi.fn(), setAuthCookie: vi.fn() }))
vi.mock('./session.server', () => ({ getSession }))
vi.mock('./service', () => ({
  AuthService: class {
    login = service.login
    logout = service.logout
    signup = service.signup
  },
  OnboardingService: class {
    submit = service.introduce
  },
}))

import { login, logout, signup, submitOnboarding } from './actions'

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [name, value] of Object.entries({ email: 'learner@example.com', locale: 'bn', password: 'a-long-enough-password', ...fields })) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  service.login.mockResolvedValue({ kind: 'success', token: 'a-token' })
  service.signup.mockResolvedValue({ kind: 'success' })
})
afterEach(() => void vi.unstubAllEnvs())

describe('the sign-up action', () => {
  test.each([
    ['SIGNUP', 'invitation'],
    ['MEMBERS_ONLY', 'true'],
  ])('makes no account with %s=%s, and shows the page that says why', async (name, value) => {
    vi.stubEnv(name, value)

    await expect(signup({ status: 'idle' }, form({ displayName: 'Learner' }))).rejects.toThrow('redirect to /bn/signup')
    expect(service.signup).not.toHaveBeenCalled()
  })

  test('makes one otherwise', async () => {
    await expect(signup({ status: 'idle' }, form({ displayName: 'Learner' }))).rejects.toThrow('redirect to /bn/onboarding')
    expect(service.signup).toHaveBeenCalled()
  })
})

test.each([
  ['the home page', '', '/bn'],
  ['the sign-in page of a site for members only, where the home page is closed to them now', 'true', '/bn/login'],
])('signing out ends at %s', async (_where, membersOnly, arrives) => {
  vi.stubEnv('MEMBERS_ONLY', membersOnly)

  await expect(logout(form({}))).rejects.toThrow(new Error(`redirect to ${arrives}`))
  expect(service.logout).toHaveBeenCalled()
  // The look of whoever left must not become the next person's on this browser.
  expect(forgetDesign).toHaveBeenCalled()
})

describe('after signing in', () => {
  test.each([
    ['the page they wanted', '/en/words/der-mann?tab=forms', '/en/words/der-mann?tab=forms'],
    ['the home page without one', undefined, '/bn'],
    ['the home page instead of another site', 'https://evil.example/en', '/bn'],
    ['the home page instead of another site without a protocol', '//evil.example', '/bn'],
    ['the home page instead of another site behind a backslash', '/\\evil.example', '/bn'],
  ])('a person arrives at %s', async (_where, next, arrives) => {
    await expect(login({ status: 'idle' }, form(next === undefined ? {} : { next }))).rejects.toThrow(`redirect to ${arrives}`)
  })
})

describe('after signing in, an account with a start page (#213)', () => {
  const chose = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, startPage: 'lid' } as const

  test.each([
    ['there', chose, undefined, '/bn/exams/lid'],
    ['in the DTZ when that is it', { ...chose, startPage: 'dtz-b1' }, undefined, '/bn/exams/dtz-b1'],
    ['at the page it was on its way to', chose, '/en/words/der-mann', '/en/words/der-mann'],
    ['on the home page when it chose none', { ...chose, startPage: 'home' }, undefined, '/bn'],
    ['on the home page once that exam is taken away', { ...chose, exams: ['dtz-b1'] }, undefined, '/bn'],
  ] as const)('arrives %s', async (_where, user, next, arrives) => {
    service.login.mockResolvedValue({ kind: 'success', token: 'a-token', user })

    await expect(login({ status: 'idle' }, form(next === undefined ? {} : { next }))).rejects.toThrow(new Error(`redirect to ${arrives}`))
  })
})

describe('after the first questions, which an invited person comes to first (#213)', () => {
  const chose = { accountStatus: 'active', exams: ['dtz-b1'], features: [], id: 7, startPage: 'dtz-b1' } as const

  test.each([
    ['the start page', chose, '/bn/exams/dtz-b1'],
    ['the home page without one', { ...chose, startPage: 'home' }, '/bn'],
    ['the home page once that exam is taken away', { ...chose, exams: [] }, '/bn'],
  ] as const)('a person arrives at %s', async (_where, user, arrives) => {
    getSession.mockResolvedValue({ profile: null, user })
    service.introduce.mockResolvedValue({ kind: 'success' })

    await expect(submitOnboarding({ status: 'idle' }, form({}))).rejects.toThrow(new Error(`redirect to ${arrives}`))
  })
})
