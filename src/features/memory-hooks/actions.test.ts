import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  memoryHooksForSession: vi.fn(),
  remove: vi.fn(),
  revalidatePath: vi.fn(),
  save: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('./memory-hooks.server', () => ({ memoryHooksForSession: mocks.memoryHooksForSession }))

const { removeMemoryHook, saveMemoryHook } = await import('./actions')

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.memoryHooksForSession.mockResolvedValue({
    learner: { id: 7 },
    service: { remove: mocks.remove, save: mocks.save },
  })
})

describe('saveMemoryHook and removeMemoryHook', () => {
  test("act for the session's learner, whatever the form says, and refresh the word page and the review", async () => {
    mocks.save.mockResolvedValue({ status: 'saved' })
    mocks.remove.mockResolvedValue({ status: 'removed' })

    const saved = form({ keepEditorsImage: 'on', keyword: 'strand', learner: '8', scene: 'a scene', slug: 'der-strand' })
    expect(await saveMemoryHook(saved)).toEqual({ status: 'saved' })
    expect(await removeMemoryHook(form({ learner: '8', slug: 'der-strand' }))).toEqual({ status: 'removed' })

    expect(mocks.save).toHaveBeenCalledWith(
      { keepEditorsImage: true, keyword: 'strand', scene: 'a scene', slug: 'der-strand' },
      { id: 7 },
    )
    expect(mocks.remove).toHaveBeenCalledWith({ slug: 'der-strand' }, { id: 7 })
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ['/(frontend)/[locale]/words/[slug]', 'page'],
      ['/(frontend)/[locale]/review', 'page'],
      ['/(frontend)/[locale]/words/[slug]', 'page'],
      ['/(frontend)/[locale]/review', 'page'],
    ])
  })

  test('a refusal or a failure refreshes nothing', async () => {
    mocks.save.mockResolvedValue({ problem: 'keyword-missing', status: 'invalid' })
    mocks.remove.mockRejectedValue(new Error('database gone'))

    expect(await saveMemoryHook(form({ slug: 'der-strand' }))).toEqual({ problem: 'keyword-missing', status: 'invalid' })
    expect(await removeMemoryHook(form({ slug: 'der-strand' }))).toEqual({ status: 'error' })
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})
