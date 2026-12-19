// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

const { review, figures } = vi.hoisted(() => ({
  figures: { dueCards: vi.fn(), reviewDays: vi.fn() },
  review: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/features/auth/session.server', () => ({
  getSession: async () => ({ user: { accountStatus: 'active', displayName: 'Test Learner', features: [], id: 1, role: 'learner' } }),
}))
vi.mock('@/features/learning/learner-state.server', () => ({ actingUser: () => ({ id: 1 }) }))
vi.mock('@/features/learning/review.server', () => ({ reviewForSession: review }))
vi.mock('./home-figures', () => ({
  PayloadHomeFigures: class {
    dueCards = figures.dueCards
    reviewDays = figures.reviewDays
  },
}))

import { personalHomeForSession } from './personal-home.server'

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('personalHomeForSession', () => {
  it('still gives a Home, without figures, when they cannot be read, and logs no values', async () => {
    review.mockRejectedValue(new TypeError('a secret value'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await personalHomeForSession()).toEqual({ home: { continue: { kind: 'browse' }, figures: null }, name: 'Test Learner' })
    // The kind of the error alone: exactly these two strings, so no message or value goes with it.
    expect(log.mock.calls).toEqual([['The figures of the personal Home could not be read:', 'TypeError']])
  })

  it('reads the reviews of a window of 400 days, not the whole log', async () => {
    review.mockResolvedValue({ learner: { id: 1, review: { collocationCards: false } } })
    figures.dueCards.mockResolvedValue(3)
    figures.reviewDays.mockResolvedValue([])
    await personalHomeForSession()
    const since = figures.reviewDays.mock.calls[0]![1] as Date
    expect(Math.round((Date.now() - since.getTime()) / 86_400_000)).toBe(400)
  })
})
