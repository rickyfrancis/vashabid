import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  revalidatePath: vi.fn(),
  setRead: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/features/auth/session.server', () => ({ getSession: mocks.getSession }))
vi.mock('@/features/learning/learner-state.server', () => ({
  actingUser: (session: { user: { id: number } }) => ({ ...session.user, collection: 'users' }),
}))
vi.mock('./read-marks.server', () => ({ readMarkService: () => ({ setRead: mocks.setRead }) }))

const { setSentenceRead } = await import('./read-marks-actions')

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 7 } })
})

describe('setSentenceRead', () => {
  test("keeps the mark for the learner from the session (never the form) and revalidates the reading pages", async () => {
    mocks.setRead.mockResolvedValue('read')

    expect(await setSentenceRead({ status: 'idle' }, form({ learner: '99', read: 'true', sentence: '12' }))).toEqual({
      status: 'read',
    })
    expect(mocks.setRead).toHaveBeenCalledWith({ read: true, sentenceId: 12 }, { collection: 'users', id: 7 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/batches/[batch]/reading', 'page')
  })

  test('marks unread', async () => {
    mocks.setRead.mockResolvedValue('unread')

    expect(await setSentenceRead({ status: 'idle' }, form({ read: 'false', sentence: '12' }))).toEqual({ status: 'unread' })
    expect(mocks.setRead).toHaveBeenCalledWith({ read: false, sentenceId: 12 }, { collection: 'users', id: 7 })
  })

  test('an expired session is a visitor: asked to sign in, nothing revalidated', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    mocks.setRead.mockResolvedValueOnce('visitor')

    expect(await setSentenceRead({ status: 'idle' }, form({ read: 'true', sentence: '12' }))).toEqual({ status: 'visitor' })
    expect(mocks.setRead).toHaveBeenLastCalledWith({ read: true, sentenceId: 12 }, null)
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  test('a failed save, or a form without a sentence, is an error', async () => {
    mocks.setRead.mockRejectedValueOnce(new Error('database down'))
    expect(await setSentenceRead({ status: 'idle' }, form({ read: 'true', sentence: '12' }))).toEqual({ status: 'error' })

    expect(await setSentenceRead({ status: 'idle' }, form({ read: 'true' }))).toEqual({ status: 'error' })
    expect(mocks.setRead).toHaveBeenCalledTimes(1)
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})
