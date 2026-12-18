// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../../app/(frontend)/[locale]/exam/mock/[mock]/answers/route'
import { POST as LETTER } from '../../../../app/(frontend)/[locale]/exam/mock/[mock]/letter/route'
import { GET } from '../../../../app/(frontend)/[locale]/exam/mock/[mock]/recording/[task]/route'
import { beginMock } from './actions'

const { getSession, service } = vi.hoisted(() => ({
  getSession: vi.fn(),
  service: { begin: vi.fn(), chooseLetter: vi.fn(), endSection: vi.fn(), handInLetter: vi.fn(), letterView: vi.fn(), played: vi.fn(), recording: vi.fn(), save: vi.fn(), saveLetter: vi.fn() },
}))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ mockServiceFor: () => service }))

/** What the page of a mock exam asks (#151): answers by number, the end of a section, a recording, the letter. */
const learner = { profile: null, user: { accountStatus: 'active', features: ['exam'], id: 7, role: 'learner', uiLocale: 'en' } }
const send = async (body: unknown, type = 'application/json') => {
  const request = new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': type }, method: 'POST' })
  const response = await POST(request, { params: Promise.resolve({ mock: '11' }) })
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}
const fromPage = { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }
const listen = async (headers: Record<string, string> = fromPage) => {
  const response = await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ mock: '11', task: '5' }) })
  return { caches: response.headers.get('cache-control'), status: response.status, type: response.headers.get('content-type') }
}
const letter = async (body: unknown) => {
  const request = new Request('http://localhost/x', { body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, method: 'POST' })
  const response = await LETTER(request, { params: Promise.resolve({ mock: '11' }) })
  return { body: await response.json(), status: response.status }
}

afterEach(() => void vi.restoreAllMocks())
beforeEach(() => {
  getSession.mockReset().mockResolvedValue(learner)
  for (const method of Object.values(service)) method.mockReset()
  service.save.mockResolvedValue({ answers: { 1: 'a' }, kind: 'open', msLeft: 1000 })
  service.recording.mockResolvedValue(Buffer.from('ID3 sound'))
})

test('answers of the open section are kept, by their number, and that a recording began', async () => {
  expect(await send({ answers: { 1: { answer: 'a', at: 5 } }, played: 5, section: 'hoeren' })).toEqual({
    body: { answers: { 1: 'a' }, kind: 'open', msLeft: 1000 },
    caches: 'private, no-store',
    status: 200,
  })
  expect(service.played).toHaveBeenCalledWith(11, 5, expect.any(Date))
  expect(service.save).toHaveBeenCalledWith(11, 'hoeren', { 1: { answer: 'a', at: 5 } }, expect.any(Date))
})

test('Schreiben: the letter task chosen is begun', async () => {
  expect((await send({ answers: {}, choose: 31, section: 'schreiben' })).body).toEqual({ kind: 'chosen' })
  expect(service.chooseLetter).toHaveBeenCalledWith(11, 31, expect.any(Date))
  expect(service.save).not.toHaveBeenCalled()
})

test('ending a section is answered without what follows: the page reads that itself', async () => {
  expect((await send({ answers: {}, end: true, section: 'lesen' })).body).toEqual({ kind: 'result', result: null })
  expect(service.endSection).toHaveBeenCalledWith(11, 'lesen', {}, expect.any(Date))
})

test.each([
  ['signed-out', null],
  ['switched-off', { ...learner, user: { ...learner.user, features: [] } }],
])('without the exam feature nothing is kept, and there is no recording or letter: %s', async (kind, session) => {
  getSession.mockResolvedValue(session)
  expect(await send({ answers: {}, section: 'hoeren' })).toMatchObject({ body: { kind }, status: 404 })
  expect((await listen()).status).toBe(404)
  expect((await letter({ account: 7, task: 3, what: 'read' })).status).toBe(404)
  expect(service.save).not.toHaveBeenCalled()
  expect(service.recording).not.toHaveBeenCalled()
  expect(service.letterView).not.toHaveBeenCalled()
})

test('only JSON is taken, and not much of it', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) expect((await send({ answers: {} }, type)).status).toBe(415)
  expect((await send('null')).status).toBe(400)
  expect((await send({ answers: { 1: 'a'.repeat(40_000) } })).status).toBe(413)
  expect(service.save).not.toHaveBeenCalled()
})

test('a recording goes to the page’s own fetch only, private and never stored on the way', async () => {
  expect(await listen()).toEqual({ caches: 'private, no-store', status: 200, type: 'audio/mpeg' })
  expect(service.recording).toHaveBeenCalledWith(11, 5, expect.any(Date))
  expect((await listen({ 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' })).status).toBe(404)
  service.recording.mockResolvedValue(null)
  expect((await listen()).status).toBe(404)
})

test('the letter of the mock is read, kept and handed in through the mock, for the account the page was made for', async () => {
  service.letterView.mockResolvedValue({ first: { id: 4 } })
  service.saveLetter.mockResolvedValue({ kind: 'saved' })
  service.handInLetter.mockResolvedValue({ kind: 'handed-in' })
  const sent = { base: 'r1', id: 4, letter: { plan: {}, text: 'Hallo' }, revision: 'r2' }

  expect(await letter({ account: 7, task: 3, what: 'read' })).toEqual({ body: { first: { id: 4 } }, status: 200 })
  expect((await letter({ account: 7, sent, what: 'save' })).body).toEqual({ kind: 'saved' })
  expect(service.saveLetter).toHaveBeenCalledWith(11, sent, expect.any(Date))
  expect((await letter({ account: 7, sent, task: 3, what: 'hand-in' })).body).toEqual({ kind: 'handed-in', view: null })
  expect(await letter({ account: 8, task: 3, what: 'read' })).toEqual({ body: { refused: 'other-account' }, status: 404 })
  expect((await letter({ account: 7, task: 3, what: 'begin' })).status).toBe(400)
})

test('when something breaks, the log holds only its kind', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = Object.assign(new Error('Failed query … params: what I chose'), { name: '08006' })
  service.save.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 1: { answer: 'a', at: 1 } }, section: 'hoeren' })).toMatchObject({ body: { kind: 'failed' }, status: 500 })
  service.recording.mockRejectedValueOnce(broken)
  expect((await listen()).status).toBe(500)
  service.begin.mockRejectedValueOnce(broken)
  expect(await beginMock(1, 'en')).toEqual({ kind: 'failed' })

  expect(log.mock.calls).toEqual([
    ['Answers of a mock exam could not be kept (08006).'],
    ['A recording of a mock exam could not be read (08006).'],
    ['A mock exam could not begin (08006).'],
  ])
})
