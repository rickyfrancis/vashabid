import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  recordResult: vi.fn(),
  revalidatePath: vi.fn(),
  setDone: vi.fn(),
  tickFinished: vi.fn(async () => {}),
}))
vi.mock('@/features/exam-area/auto-tick.server', () => ({ tickFinished: mocks.tickFinished }))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/features/auth/session.server', () => ({ getSession: mocks.getSession }))
vi.mock('./grammar-path.server', () => ({
  grammarProgressService: () => ({ recordResult: mocks.recordResult, setDone: mocks.setDone }),
}))
vi.mock('./learner-state.server', () => ({
  actingUser: (session: { user: { id: number } }) => ({ ...session.user, collection: 'users' }),
}))

const { recordExerciseResult, setGrammarTopicDone } = await import('./grammar-path-actions')

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 7 } })
})

describe('recordExerciseResult', () => {
  test("keeps the learner's result (the learner from the session) and revalidates the grammar pages", async () => {
    mocks.recordResult.mockResolvedValue('kept')

    expect(await recordExerciseResult({ attemptId: "6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90", exerciseId: 11, given: { blanks: ["den"] } })).toBe('kept')
    expect(mocks.recordResult).toHaveBeenCalledWith({ attemptId: "6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90", exerciseId: 11, given: { blanks: ["den"] } }, { collection: 'users', id: 7 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/grammar', 'layout')
  })

  test('a visitor, or a failed save, revalidates nothing', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    mocks.recordResult.mockResolvedValueOnce('visitor')
    expect(await recordExerciseResult({ attemptId: "6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90", exerciseId: 11, given: { blanks: ["den"] } })).toBe('visitor')
    expect(mocks.recordResult).toHaveBeenLastCalledWith({ attemptId: "6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90", exerciseId: 11, given: { blanks: ["den"] } }, null)

    mocks.recordResult.mockRejectedValueOnce(new Error('database down'))
    expect(await recordExerciseResult({ attemptId: "6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90", exerciseId: 11, given: { blanks: ["den"] } })).toBe('error')

    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

describe('setGrammarTopicDone', () => {
  test("marking a topic as done ticks the topic's entry in the plan of the day; marking it as not done does not (#170)", async () => {
    mocks.setDone.mockResolvedValue('not-done')
    await setGrammarTopicDone({ status: 'idle' }, form({ done: 'false', slug: 'dative' }))
    expect(mocks.tickFinished).not.toHaveBeenCalled()

    mocks.setDone.mockResolvedValue('done')
    await setGrammarTopicDone({ status: 'idle' }, form({ done: 'true', slug: 'dative' }))
    expect(mocks.tickFinished).toHaveBeenCalledExactlyOnceWith({ id: 7 }, { href: '/grammar/dative', kind: 'grammar' })
  })

  test('stores the mark from the form and revalidates the grammar pages', async () => {
    mocks.setDone.mockResolvedValue('done')

    expect(await setGrammarTopicDone({ status: 'idle' }, form({ done: 'true', slug: 'dative' }))).toEqual({ status: 'done' })
    expect(mocks.setDone).toHaveBeenCalledWith({ done: true, slug: 'dative' }, { collection: 'users', id: 7 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/(frontend)/[locale]/grammar', 'layout')
  })

  test('a form without a topic is an error', async () => {
    expect(await setGrammarTopicDone({ status: 'idle' }, form({ done: 'true' }))).toEqual({ status: 'error' })
    expect(mocks.setDone).not.toHaveBeenCalled()
  })
})
