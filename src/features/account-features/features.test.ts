// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))

import { accountFeatures, examsOf, hasExam, hasFeature } from './features'
import { examSession, requireExam, requireFeature } from './require-feature.server'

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

describe('which exams an account may use (#213)', () => {
  test('are those an admin granted, in the order of the registry', () => {
    expect(examsOf({ ...user, exams: ['lid', 'dtz-b1'] })).toEqual(['dtz-b1', 'lid'])
    expect([hasExam({ ...user, exams: ['lid'] }, 'lid'), hasExam({ ...user, exams: ['lid'] }, 'dtz-b1')]).toEqual([true, false])
  })

  test.each([
    ['nobody', null],
    ['an account without any', { accountStatus: 'active', exams: [] }],
    ['an empty list', { accountStatus: 'active', exams: null }],
    ['an admin as such', { accountStatus: 'active', exams: [], role: 'admin' }],
    ['a suspended account', { accountStatus: 'suspended', exams: ['dtz-b1', 'lid'] }],
  ])('are none for %s', (_whom, account) => {
    expect(examsOf(account as never)).toEqual([])
    expect([hasExam(account as never, 'dtz-b1'), hasExam(account as never, 'lid')]).toEqual([false, false])
  })
})

describe('a page and a route of an exam', () => {
  beforeEach(() => void getSession.mockReset())
  const granted = { profile: null, user: { ...user, exams: ['lid'] } }

  test('are there for an account granted the exam', async () => {
    getSession.mockResolvedValue(granted)

    await expect(requireExam('lid')).resolves.toMatchObject({ user: { id: 7 } })
    await expect(examSession('lid')).resolves.toMatchObject({ refused: null })
  })

  test('are not for an account granted only another', async () => {
    getSession.mockResolvedValue(granted)

    await expect(requireExam('dtz-b1')).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    await expect(examSession('dtz-b1')).resolves.toEqual({ refused: 'switched-off', session: null })
  })

  test('tell a visitor apart', async () => {
    getSession.mockResolvedValue(null)

    await expect(requireExam('lid')).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    await expect(examSession('lid')).resolves.toEqual({ refused: 'signed-out', session: null })
  })
})
