// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const { findExamFocus, forgetDesign, getSession, service } = vi.hoisted(() => ({ findExamFocus: vi.fn(), forgetDesign: vi.fn(), getSession: vi.fn(), service: { introduce: vi.fn(), login: vi.fn(), logout: vi.fn(), signup: vi.fn() } }))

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
vi.mock('@/features/exam-area/focus.server', () => ({ findExamFocus }))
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

describe('after signing in, an account with the exam feature (#136)', () => {
  const withExam = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7 } as const

  test.each([
    ['in the exam area', withExam, true, undefined, '/bn/exam'],
    ['at the page it was on its way to', withExam, true, '/en/words/der-mann', '/en/words/der-mann'],
    ['on the home page when it switched that off', withExam, false, undefined, '/bn'],
    ['on the home page without the feature', { ...withExam, exams: [] }, true, undefined, '/bn'],
  ] as const)('arrives %s', async (_where, user, focus, next, arrives) => {
    service.login.mockResolvedValue({ kind: 'success', token: 'a-token', user })
    findExamFocus.mockResolvedValue(focus)

    await expect(login({ status: 'idle' }, form(next === undefined ? {} : { next }))).rejects.toThrow(new Error(`redirect to ${arrives}`))
  })
})

describe('after the first questions, which an invited person comes to first (#136)', () => {
  const withExam = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7 } as const

  test.each([
    ['the exam area with the feature', withExam, true, '/bn/exam'],
    ['the home page when that is switched off', withExam, false, '/bn'],
    ['the home page without the feature', { ...withExam, exams: [] }, true, '/bn'],
  ] as const)('a person arrives at %s', async (_where, user, focus, arrives) => {
    getSession.mockResolvedValue({ profile: null, user })
    service.introduce.mockResolvedValue({ kind: 'success' })
    findExamFocus.mockResolvedValue(focus)

    await expect(submitOnboarding({ status: 'idle' }, form({}))).rejects.toThrow(new Error(`redirect to ${arrives}`))
  })
})
