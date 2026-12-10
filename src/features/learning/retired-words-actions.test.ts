import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  move: vi.fn(),
  remove: vi.fn(),
  retiredWordsForSession: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('./retired-words.server', () => ({ retiredWordsForSession: mocks.retiredWordsForSession }))

const { moveRetiredWord, removeRetiredWord } = await import('./retired-words-actions')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.retiredWordsForSession.mockResolvedValue({
    learner: { id: 7 },
    service: { move: mocks.move, remove: mocks.remove },
  })
})

describe('removeRetiredWord and moveRetiredWord', () => {
  test("act for the session's learner and revalidate the review and batch pages", async () => {
    mocks.remove.mockResolvedValue({ status: 'removed' })
    mocks.move.mockResolvedValue({ status: 'moved' })

    expect(await removeRetiredWord({ wordId: 40 })).toEqual({ status: 'removed' })
    expect(await moveRetiredWord({ wordId: 41 })).toEqual({ status: 'moved' })

    expect(mocks.remove).toHaveBeenCalledWith({ id: 7 }, { wordId: 40 })
    expect(mocks.move).toHaveBeenCalledWith({ id: 7 }, { wordId: 41 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/review', 'page')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/batches', 'layout')
  })

  test('a visitor gets nothing; a failure is an error and revalidates nothing', async () => {
    mocks.retiredWordsForSession.mockResolvedValueOnce(null)
    expect(await removeRetiredWord({ wordId: 40 })).toEqual({ status: 'visitor' })

    mocks.move.mockRejectedValueOnce(new Error('database gone'))
    expect(await moveRetiredWord({ wordId: 41 })).toEqual({ status: 'error' })

    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})
