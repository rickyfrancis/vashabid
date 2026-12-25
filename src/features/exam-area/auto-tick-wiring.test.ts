// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { checkedTest, finishSpeaking, finishTest, requireFeature, tickFinished } = vi.hoisted(() => ({
  checkedTest: vi.fn(),
  finishSpeaking: vi.fn(),
  finishTest: vi.fn(),
  requireFeature: vi.fn(),
  tickFinished: vi.fn(async () => {}),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/features/account-features/require-feature.server', () => ({ examSession: async () => ({ session: { user: { id: 7 } } }), requireExam: requireFeature }))
vi.mock('./auto-tick.server', () => ({ tickFinished }))
vi.mock('./speaking/service', () => ({ speakingServiceFor: () => ({ finish: finishSpeaking }) }))
vi.mock('./lid/service', () => ({ lidServiceFor: () => ({ finishTest, saveTest: vi.fn(), test: checkedTest }) }))

const learner = { id: 7 }

beforeEach(() => {
  vi.clearAllMocks()
  requireFeature.mockResolvedValue({ user: learner })
})

describe('the plan of the day ticks what is finished (#170)', () => {
  test('a speaking task that is kept ticks its entry; one that is not found ticks nothing', async () => {
    const { finishSpeakingTask } = await import('./speaking/actions')
    finishSpeaking.mockResolvedValue(false)
    await finishSpeakingTask(12)
    expect(tickFinished).not.toHaveBeenCalled()

    finishSpeaking.mockResolvedValue(true)
    await finishSpeakingTask(12)
    expect(tickFinished).toHaveBeenCalledExactlyOnceWith(learner, { href: '/exams/dtz-b1/practise/speaking/12', kind: 'speaking' })
  })

  test('a test "Leben in Deutschland" that is handed in ticks its entry; saving answers does not', async () => {
    const { answerLidTest } = await import('./lid/routes.server')
    const send = (body: object) =>
      answerLidTest(new Request('http://localhost/x', { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, method: 'POST' }), '5')

    await send({ answers: {} })
    expect(tickFinished).not.toHaveBeenCalled()

    finishTest.mockResolvedValue(false)
    await send({ answers: {}, end: true })
    expect(tickFinished).not.toHaveBeenCalled()

    // Handed in without a single answer: nothing was practised.
    finishTest.mockResolvedValue(true)
    checkedTest.mockResolvedValue({ checked: [{ given: null }], kind: 'finished' })
    await send({ answers: {}, end: true })
    expect(tickFinished).not.toHaveBeenCalled()

    // Ended by the clock, though answered.
    checkedTest.mockResolvedValue({ checked: [{ given: 'b' }], kind: 'finished', timeUp: true })
    await send({ answers: {}, end: true })
    expect(tickFinished).not.toHaveBeenCalled()

    checkedTest.mockResolvedValue({ checked: [{ given: null }, { given: 'b' }], kind: 'finished', timeUp: false })
    await send({ answers: {}, end: true })
    expect(tickFinished).toHaveBeenCalledExactlyOnceWith({ id: 7 }, { href: '/exams/lid', kind: 'lid' }, expect.any(Date))
  })
})
