// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/dictation/[task]/check/route'
import { GET } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/dictation/[task]/clip/[sentence]/route'

const { getSession, service } = vi.hoisted(() => ({ getSession: vi.fn(), service: { check: vi.fn(), clip: vi.fn() } }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ dictationServiceFor: () => service }))

/** What the dictation page asks (#146): a sentence's clip, and the check of what was written. */
const learner = { profile: null, user: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' } }
const send = async (body: unknown, type = 'application/json') => {
  const request = new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': type }, method: 'POST' })
  const response = await POST(request, { params: Promise.resolve({ task: '4' }) })
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}
/** As the page's `fetch` asks for it. */
const fromPage = { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }
const listen = async (sentence = '1', headers: Record<string, string> = fromPage) => {
  const response = await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ sentence, task: '4' }) })
  return { body: Buffer.from(await response.arrayBuffer()), caches: response.headers.get('cache-control'), status: response.status, type: response.headers.get('content-type') }
}
const checked = { given: 'ab 9 Uhr', isRight: true, sentence: 'Ab 9 Uhr.', words: [] }

afterEach(() => void vi.restoreAllMocks())
beforeEach(() => {
  getSession.mockReset().mockResolvedValue(learner)
  service.check.mockReset().mockResolvedValue(checked)
  service.clip.mockReset().mockResolvedValue(Buffer.from('ID3 clip'))
})

test('a check is answered with what was right, and never kept on the way', async () => {
  expect(await send({ given: 'ab 9 Uhr', sentence: 1 })).toEqual({ body: { checked, kind: 'checked' }, caches: 'private, no-store', status: 200 })
  expect(service.check).toHaveBeenCalledWith(4, 1, 'ab 9 Uhr', expect.any(Date))
  service.check.mockResolvedValue(null)
  expect(await send({ given: 'x', sentence: 9 })).toMatchObject({ body: { kind: 'gone' }, status: 404 })
})

test('the clip of a sentence, for the learner whose task it is', async () => {
  expect(await listen()).toEqual({ body: Buffer.from('ID3 clip'), caches: 'private, no-store', status: 200, type: 'audio/mpeg' })
  expect(service.clip).toHaveBeenCalledWith(4, 1, expect.any(Date))
  service.clip.mockResolvedValue(null)
  expect((await listen()).status).toBe(404)
  expect((await listen('x')).status).toBe(404)
})

test.each([
  ['signed-out', null],
  ['switched-off', { ...learner, user: { ...learner.user, exams: [] } }],
])('without the exam feature there is nothing: %s', async (kind, session) => {
  getSession.mockResolvedValue(session)
  expect(await send({ given: 'x', sentence: 1 })).toMatchObject({ body: { kind }, status: 404 })
  expect((await listen()).status).toBe(404)
  expect(service.check).not.toHaveBeenCalled()
  expect(service.clip).not.toHaveBeenCalled()
})

test('only JSON is taken, and not much of it', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) expect((await send({ given: 'x', sentence: 1 }, type)).status).toBe(415)
  expect((await send('no json')).status).toBe(400)
  expect((await send({ given: 'x'.repeat(5000), sentence: 1 })).status).toBe(413)
  expect(service.check).not.toHaveBeenCalled()
})

test('when something breaks, the log holds only its kind, never what was written', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = Object.assign(new Error('Failed query … params: what I wrote'), { name: '08006' })
  service.check.mockRejectedValueOnce(broken)
  expect(await send({ given: 'what I wrote', sentence: 1 })).toMatchObject({ body: { kind: 'failed' }, status: 500 })
  service.clip.mockRejectedValueOnce(broken)
  expect((await listen()).status).toBe(500)
  expect(log.mock.calls).toEqual([['A dictation sentence could not be checked (08006).'], ['The clip of a dictation sentence could not be read (08006).']])
})

test('a clip is not opened as a page of its own', async () => {
  expect((await listen('1', { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' })).status).toBe(404)
  expect((await listen('1', {})).status).toBe(404)
})
