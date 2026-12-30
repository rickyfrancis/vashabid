// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerStudyCheckRequest } from './answer-request'

const { getSession, service, studyCheckServiceFor } = vi.hoisted(() => {
  const service = { again: vi.fn(), check: vi.fn(), open: vi.fn() }
  return { getSession: vi.fn(), service, studyCheckServiceFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ studyCheckServiceFor }))

const user = { accountStatus: 'active', exams: ['dtz-b1'], features: [], id: 7, role: 'learner', uiLocale: 'en' }
const view = { attempts: [], offer: { kind: 'unavailable' } }
const ask = async (body: object) => {
  const response = await answerStudyCheckRequest(
    new Request('http://localhost/x', { body: JSON.stringify({ account: 7, ...body }), headers: { 'Content-Type': 'application/json' }, method: 'POST' }),
  )
  return { body: await response.json(), status: response.status }
}

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
  service.open.mockResolvedValue(view)
})

test.each([
  ['an ended session', null, {}, 'signed-out'],
  ['an account without the exam', { profile: null, user: { ...user, exams: [] } }, {}, 'switched-off'],
  ['another account than the page was made for', { profile: null, user }, { account: 8 }, 'other-account'],
])('%s gets nothing, and a reason (#264)', async (_what, session, changes, refused) => {
  getSession.mockResolvedValue(session)
  expect(await ask({ letter: 'heizung', what: 'read', ...changes })).toEqual({ body: { refused }, status: 404 })
  expect(studyCheckServiceFor).not.toHaveBeenCalled()
})

test('reads, checks and checks again, each with the view that follows', async () => {
  expect(await ask({ letter: 'heizung', what: 'read' })).toEqual({ body: view, status: 200 })
  service.check.mockResolvedValue('sent')
  expect(await ask({ letter: 'heizung', take: 'take-0001', text: 'Hallo', what: 'check' })).toEqual({ body: { kind: 'sent', view }, status: 200 })
  expect(service.check).toHaveBeenCalledWith('heizung', 'Hallo', 'take-0001')
  expect(await ask({ attempt: 3, letter: 'heizung', what: 'again' })).toEqual({ body: view, status: 200 })
  expect(service.again).toHaveBeenCalledWith(3)
})
