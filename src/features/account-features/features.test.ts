// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))

import { accountFeatures, hasFeature } from './features'
import { requireFeature } from './require-feature.server'

const user = { accountStatus: 'active', features: ['ai'], id: 7, role: 'learner' } as const

describe('whether an account has a feature', () => {
  test('is what an admin switched on, and nothing else', () => {
    expect([...accountFeatures]).toEqual(['exam', 'ai'])
    expect([hasFeature({ ...user, features: ['ai'] }, 'ai'), hasFeature({ ...user, features: ['ai'] }, 'exam')]).toEqual([true, false])
  })

  test.each([
    ['nobody', null],
    ['nobody at all', undefined],
    ['an account nobody switched one on for', { accountStatus: 'active' }],
    ['an account without any', { accountStatus: 'active', features: [] }],
    ['an empty list', { accountStatus: 'active', features: null }],
    ['an admin as such', { accountStatus: 'active', features: [], role: 'admin' }],
    ['a suspended account', { accountStatus: 'suspended', features: ['exam', 'ai'] }],
  ])('is no for %s', (_whom, account) => {
    for (const feature of accountFeatures) expect(hasFeature(account as never, feature)).toBe(false)
  })
})

describe('a page of a feature', () => {
  beforeEach(() => void getSession.mockReset())

  test('is there for an account that has it', async () => {
    getSession.mockResolvedValue({ profile: null, user })

    await expect(requireFeature('ai')).resolves.toMatchObject({ user: { id: 7 } })
  })

  test.each([
    ['an account without it', { profile: null, user: { ...user, features: ['exam'] } }],
    ['a visitor', null],
  ])('is the normal not-found page for %s', async (_whom, session) => {
    getSession.mockResolvedValue(session)

    await expect(requireFeature('ai')).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })
})
