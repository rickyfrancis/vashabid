// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerConversationRequest } from './routes'

const { conversationFor, getSession, service } = vi.hoisted(() => {
  const service = { askAgain: vi.fn(), open: vi.fn() }
  return { conversationFor: vi.fn(() => service), getSession: vi.fn(), service }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ conversationFor }))

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: ['ai'], id: 7, role: 'learner', uiLocale: 'en' }
const ask = async (account: number, body: object) => {
  const response = await answerConversationRequest(
    new Request('http://localhost/en/exams/dtz-b1/practise/speaking/conversations', {
      body: JSON.stringify({ account, ...body }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }),
  )
  return { body: await response.json(), cache: response.headers.get('cache-control'), status: response.status }
}

beforeEach(() => {
  vi.clearAllMocks()
  service.open.mockResolvedValue({ task: { id: 9 } })
})

test('asking the partner again is limited per account and hour; only a turn that was asked for again counts (fix 1, L1)', async () => {
  getSession.mockResolvedValue({ profile: null, user: { ...user, id: 80 } })
  const again = () => ask(80, { answer: 3, index: 1, task: 9, what: 'ask-again' })
  // Not asked for again (not failed, or no more): nothing counted.
  service.askAgain.mockResolvedValue(false)
  for (let asked = 0; asked < 25; asked += 1) expect((await again()).status).toBe(200)
  service.askAgain.mockResolvedValue(true)
  for (let asked = 0; asked < 20; asked += 1) expect(await again()).toMatchObject({ body: { view: { task: { id: 9 } } }, status: 200 })
  expect(await again()).toEqual({ body: { refused: 'too-many' }, cache: 'private, no-store', status: 429 })
  expect(service.askAgain).toHaveBeenCalledTimes(45)

  // Another account has its own hour.
  getSession.mockResolvedValue({ profile: null, user: { ...user, id: 81 } })
  expect((await ask(81, { answer: 3, index: 1, task: 9, what: 'ask-again' })).status).toBe(200)
})
