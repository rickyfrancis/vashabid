// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerWritingRequest } from './answer-request'

const { getSession, service, writingServiceFor } = vi.hoisted(() => {
  const service = { begin: vi.fn(), beginSecond: vi.fn(), gradeAgain: vi.fn(), handIn: vi.fn(), open: vi.fn(), save: vi.fn() }
  return { getSession: vi.fn(), service, writingServiceFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ writingServiceFor }))

const user = { accountStatus: 'active', features: ['exam'], id: 7, role: 'learner', uiLocale: 'en' }
const ask = async (body: unknown) => {
  const response = await answerWritingRequest(new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), method: 'POST' }))
  return { body: await response.json(), status: response.status }
}

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
})

test.each([
  ['an ended session', null, 'signed-out'],
  ['a feature that was switched off', { profile: null, user: { ...user, features: ['ai'] } }, 'switched-off'],
])('%s gets an answer that says so, so that the page keeps the text', async (_what, session, refused) => {
  getSession.mockResolvedValue(session)
  expect(await ask({ sent: {}, what: 'save' })).toEqual({ body: { refused }, status: 404 })
  expect(writingServiceFor).not.toHaveBeenCalled()
})

test('saves, and hands in with the view that follows', async () => {
  service.save.mockResolvedValue({ kind: 'saved' })
  service.handIn.mockResolvedValue({ kind: 'handed-in' })
  service.open.mockResolvedValue({ mode: 'exam' })
  expect(await ask({ sent: { id: 1 }, what: 'save' })).toEqual({ body: { kind: 'saved' }, status: 200 })
  expect(service.save).toHaveBeenCalledWith({ id: 1 })
  expect(await ask({ sent: { id: 1 }, task: 9, what: 'hand-in' })).toEqual({ body: { kind: 'handed-in', view: { mode: 'exam' } }, status: 200 })
  expect(service.open).toHaveBeenCalledWith(9)
})

test('an account without AI agrees to nothing', async () => {
  expect((await ask({ provider: 'anthropic', what: 'agree' })).body).toEqual({ kind: 'failed' })
})

test.each([['no JSON'], [{}], [{ what: 'toString' }], [{ what: 'constructor' }], ['null']])('refuses what it does not know: %j', async (body) => {
  expect((await ask(body)).status).toBe(400)
})
