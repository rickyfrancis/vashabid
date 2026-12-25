// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/listening/attempt/[attempt]/answers/route'
import { GET } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/listening/attempt/[attempt]/audio/route'
import { beginListening } from './actions'

const { getSession, service } = vi.hoisted(() => ({
  getSession: vi.fn(),
  service: { items: { begin: vi.fn(), finish: vi.fn(), save: vi.fn() }, played: vi.fn(), recording: vi.fn(), result: vi.fn() },
}))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ listeningServiceFor: () => service }))

/** What the page of a listening attempt asks (#146): answers, that the recording began, and the recording. */
const learner = { profile: null, user: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' } }
const send = async (body: unknown, type = 'application/json') => {
  const request = new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': type }, method: 'POST' })
  const response = await POST(request, { params: Promise.resolve({ attempt: '11' }) })
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}
/** As the page's `fetch` asks for it. */
const fromPage = { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }
const listen = async (headers: Record<string, string> = fromPage) => {
  const response = await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ attempt: '11' }) })
  return { body: Buffer.from(await response.arrayBuffer()), caches: response.headers.get('cache-control'), status: response.status, type: response.headers.get('content-type') }
}

afterEach(() => void vi.restoreAllMocks())
beforeEach(() => {
  getSession.mockReset().mockResolvedValue(learner)
  service.items.save.mockReset().mockResolvedValue({ answers: { 0: 'a' }, kind: 'open', msLeft: null })
  service.items.finish.mockReset().mockResolvedValue(true)
  service.played.mockReset().mockResolvedValue(undefined)
  service.recording.mockReset().mockResolvedValue(Buffer.from('ID3 sound'))
  service.result.mockReset().mockResolvedValue({ attempt: { id: 11 }, nextTaskId: 9 })
})

test('answers are kept, and that the recording began, before it says what is kept', async () => {
  expect(await send({ answers: { 0: 'a' }, played: true })).toEqual({ body: { answers: { 0: 'a' }, kind: 'open', msLeft: null }, caches: 'private, no-store', status: 200 })
  expect(service.played).toHaveBeenCalledWith(11, expect.any(Date))
  expect(service.items.save).toHaveBeenCalledWith(11, { 0: 'a' }, expect.any(Date))
  await send({ answers: {} })
  expect(service.played).toHaveBeenCalledTimes(1)
})

test('handing in is answered with the result', async () => {
  expect((await send({ answers: { 0: 'a' }, end: true })).body).toEqual({ kind: 'result', result: { attempt: { id: 11 }, nextTaskId: 9 } })
  expect(service.items.finish).toHaveBeenCalledWith(11, { 0: 'a' }, expect.any(Date))
})

test.each([
  ['signed-out', null],
  ['switched-off', { ...learner, user: { ...learner.user, exams: [] } }],
])('without the exam feature nothing is kept and there is no recording: %s', async (kind, session) => {
  getSession.mockResolvedValue(session)
  expect(await send({ answers: { 0: 'a' }, played: true })).toMatchObject({ body: { kind }, status: 404 })
  expect((await listen()).status).toBe(404)
  expect(service.recording).not.toHaveBeenCalled()
  expect(service.played).not.toHaveBeenCalled()
})

test('only JSON is taken, and not much of it', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) expect((await send({ answers: {} }, type)).status).toBe(415)
  expect((await send('null')).status).toBe(400)
  expect((await send({ answers: { 0: 'a'.repeat(20_000) } })).status).toBe(413)
  expect(service.items.save).not.toHaveBeenCalled()
})

test('the recording comes for this attempt only, private and never stored on the way', async () => {
  expect(await listen()).toEqual({ body: Buffer.from('ID3 sound'), caches: 'private, no-store', status: 200, type: 'audio/mpeg' })
  service.recording.mockResolvedValue(null)
  expect((await listen()).status).toBe(404)
})

test('the recording is not opened as a page of its own, nor asked for without saying how', async () => {
  const refused: Record<string, string>[] = [{ 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' }, { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'cors' }, { 'sec-fetch-dest': 'audio', 'sec-fetch-mode': 'no-cors' }, {}]
  for (const headers of refused) {
    expect({ headers, status: (await listen(headers)).status }).toEqual({ headers, status: 404 })
  }
  expect(service.recording).not.toHaveBeenCalled()
  expect((await listen({ 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'same-origin' })).status).toBe(200)
})

test('when something breaks, the log holds only its kind', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = Object.assign(new Error('Failed query … params: what I chose'), { name: '08006' })
  service.items.save.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 0: 'a' } })).toMatchObject({ body: { kind: 'failed' }, status: 500 })
  service.recording.mockRejectedValueOnce(broken)
  expect((await listen()).status).toBe(500)
  service.items.begin.mockRejectedValueOnce(broken)
  expect(await beginListening(21, 'practice', 'en')).toEqual({ kind: 'failed' })

  expect(log.mock.calls).toEqual([
    ['Answers to a listening task could not be kept (08006).'],
    ['The recording of a listening task could not be read (08006).'],
    ['A listening task could not begin (08006).'],
  ])
})
