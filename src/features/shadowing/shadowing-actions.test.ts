import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), keep: vi.fn(), sentencesForRequest: vi.fn() }))

vi.mock('@/features/auth/session.server', () => ({ getSession: mocks.getSession }))
vi.mock('@/features/learning/learner-state.server', () => ({
  actingUser: (session: { user: { id: number } }) => ({ ...session.user, collection: 'users' }),
}))
vi.mock('./shadowing.server', () => ({
  getShadowingSentences: mocks.sentencesForRequest,
  shadowingService: () => ({ keep: mocks.keep }),
}))

const { keepShadowedSentence, moreShadowingSentences } = await import('./shadowing-actions')

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.getSession.mockResolvedValue({ user: { id: 7 } })
})

describe('keepShadowedSentence', () => {
  test("keeps it for the learner of the session, on the server's day, whatever the request says", async () => {
    mocks.keep.mockResolvedValue('kept')
    const before = Date.now()
    const input = { day: '2020-01-01', learner: 99, rating: 'easy', ref: 'example-12' }
    expect(await keepShadowedSentence(input as never)).toBe('kept')
    const [sentence, learner, now] = mocks.keep.mock.calls[0]
    expect(sentence).toEqual({ rating: 'easy', ref: 'example-12' })
    expect(learner).toEqual({ collection: 'users', id: 7 })
    expect(now.getTime()).toBeGreaterThanOrEqual(before)
  })

  test('tells a learner whose session has ended', async () => {
    mocks.getSession.mockResolvedValue(null)
    mocks.keep.mockResolvedValue('visitor')
    expect(await keepShadowedSentence({ rating: null, ref: 'example-12' })).toBe('visitor')
    expect(mocks.keep.mock.calls[0][1]).toBeNull()
  })

  test('answers an error when it cannot be kept', async () => {
    mocks.keep.mockRejectedValue(new Error('database down'))
    expect(await keepShadowedSentence({ rating: null, ref: 'example-12' })).toBe('error')
    expect(await keepShadowedSentence(null as never)).toBe('error')
  })
})

describe('moreShadowingSentences', () => {
  test('answers the sentences after those already seen', async () => {
    const next = { more: false, sentences: [] }
    mocks.sentencesForRequest.mockResolvedValue(next)
    expect(await moreShadowingSentences(['example-1', 'reading-2'])).toBe(next)
    expect(mocks.sentencesForRequest).toHaveBeenCalledWith({ seen: ['example-1', 'reading-2'] })
  })

  test('reads nothing for a request that is no list of sentences, and little of an endless one', async () => {
    for (const seen of ['example-1', [1], null, ['x'.repeat(100)]]) expect(await moreShadowingSentences(seen as never)).toBeNull()
    expect(mocks.sentencesForRequest).not.toHaveBeenCalled()

    await moreShadowingSentences(Array.from({ length: 5000 }, (_, index) => `example-${index + 1}`))
    expect(mocks.sentencesForRequest.mock.calls[0][0].seen).toHaveLength(1000)
    expect(mocks.sentencesForRequest.mock.calls[0][0].seen.at(-1)).toBe('example-5000')
  })

  test('answers null when they cannot be read', async () => {
    mocks.sentencesForRequest.mockRejectedValue(new Error('database down'))
    expect(await moreShadowingSentences([])).toBeNull()
  })
})
