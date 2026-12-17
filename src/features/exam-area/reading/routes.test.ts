// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../../app/(frontend)/[locale]/exam/practise/reading/attempt/[attempt]/answers/route'
import { GET } from '../../../../app/(frontend)/[locale]/exam/practise/reading/words/[slug]/route'

const { getSession, service } = vi.hoisted(() => ({
  getSession: vi.fn(),
  service: { items: { finish: vi.fn(), save: vi.fn() }, result: vi.fn(), wordMeaning: vi.fn() },
}))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ readingServiceFor: () => service }))

/** What a page asks while it holds answers (#139): it is told why it was refused, and never sent elsewhere. */
const learner = { profile: null, user: { accountStatus: 'active', features: ['exam'], id: 7, role: 'learner', uiLocale: 'en' } }
const send = async (body: unknown, attempt = '11') => {
  const request = new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), method: 'POST' })
  const response = await POST(request, { params: Promise.resolve({ attempt }) })
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}

beforeEach(() => {
  getSession.mockReset().mockResolvedValue(learner)
  service.items.save.mockReset().mockResolvedValue({ answers: { 0: 'a' }, kind: 'open', msLeft: null })
  service.items.finish.mockReset().mockResolvedValue(true)
  service.result.mockReset().mockResolvedValue({ attempt: { id: 11 }, nextTaskId: 9 })
})

test('answers are kept, and the page is told what is kept', async () => {
  expect(await send({ answers: { 0: 'a' } })).toEqual({ body: { answers: { 0: 'a' }, kind: 'open', msLeft: null }, caches: 'private, no-store', status: 200 })
  expect(service.items.save).toHaveBeenCalledWith(11, { 0: 'a' }, expect.any(Date))
  expect(service.items.finish).not.toHaveBeenCalled()
})

test('handing in is answered with the result', async () => {
  expect((await send({ answers: { 0: 'a' }, end: true })).body).toEqual({ kind: 'result', result: { attempt: { id: 11 }, nextTaskId: 9 } })
  expect(service.items.finish).toHaveBeenCalledWith(11, { 0: 'a' }, expect.any(Date))
  service.items.finish.mockResolvedValue(false)
  expect((await send({ answers: {}, end: true })).body).toEqual({ kind: 'gone' })
})

test.each([
  ['signed-out', null],
  ['switched-off', { ...learner, user: { ...learner.user, features: [] } }],
])('it says why nothing was kept: %s', async (kind, session) => {
  getSession.mockResolvedValue(session)
  expect(await send({ answers: { 0: 'a' } })).toMatchObject({ body: { kind }, status: 404 })
  expect(await send({ answers: { 0: 'a' }, end: true })).toMatchObject({ body: { kind }, status: 404 })
  expect(service.items.save).not.toHaveBeenCalled()
  expect(service.items.finish).not.toHaveBeenCalled()
  expect((await GET(new Request('http://localhost/x'), { params: Promise.resolve({ slug: 'kalt' }) })).status).toBe(404)
  expect(service.wordMeaning).not.toHaveBeenCalled()
})

test.each(['no json', 'null', '7'])('a body that is no answer is refused: %s', async (body) => {
  expect((await send(body)).status).toBe(400)
  expect(service.items.save).not.toHaveBeenCalled()
})

test('a word that has no page has no meaning', async () => {
  service.wordMeaning.mockResolvedValueOnce({ headword: 'kalt' }).mockResolvedValueOnce(null)
  const word = async () => (await GET(new Request('http://localhost/x'), { params: Promise.resolve({ slug: 'kalt' }) })).json()
  expect(await word()).toEqual({ headword: 'kalt' })
  expect(await word()).toBeNull()
})
