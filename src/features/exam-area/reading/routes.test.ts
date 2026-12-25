// @vitest-environment node
import type { Payload } from 'payload'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { POST } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/reading/attempt/[attempt]/answers/route'
import { GET } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/reading/words/[slug]/route'
import { PayloadItemAttempts } from '../item-tasks/repository'
import { beginReading } from './actions'

const { getSession, service } = vi.hoisted(() => ({
  getSession: vi.fn(),
  service: { items: { begin: vi.fn(), finish: vi.fn(), save: vi.fn() }, result: vi.fn(), wordMeaning: vi.fn() },
}))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ readingServiceFor: () => service }))

/** What a page asks while it holds answers (#139): it is told why it was refused, and never sent elsewhere. */
const learner = { profile: null, user: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' } }
const send = async (body: unknown, type = 'application/json') => {
  const request = new Request('http://localhost/x', { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': type }, method: 'POST' })
  const response = await POST(request, { params: Promise.resolve({ attempt: '11' }) })
  return { body: await response.json(), caches: response.headers.get('cache-control'), status: response.status }
}

afterEach(() => void vi.restoreAllMocks())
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
  ['switched-off', { ...learner, user: { ...learner.user, exams: [] } }],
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

test('only JSON is taken, which no form of another site can send', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'text/plain; application/json']) expect((await send({ answers: {} }, type)).status).toBe(415)
  expect(service.items.save).not.toHaveBeenCalled()
  expect((await send({ answers: {} }, 'application/json; charset=utf-8')).status).toBe(200)
})

test('when something breaks, the page is told so, and the log holds nothing of the answers', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const ofDrizzle = Object.assign(new Error('Failed query: update … params: what I chose'), { cause: { code: '08006' }, params: ['what I chose'] })
  const payload = { db: { drizzle: { transaction: () => Promise.reject(ofDrizzle) } } } as unknown as Payload
  const broken = await new PayloadItemAttempts({ id: 7 }, async () => payload).save(11, {}, new Date()).catch((error: unknown) => error)
  const failed = { body: { kind: 'failed' }, caches: 'private, no-store', status: 500 }

  service.items.save.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 0: 'what I chose' } })).toEqual(failed)
  service.items.finish.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 0: 'what I chose' }, end: true })).toEqual(failed)
  service.result.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 0: 'what I chose' }, end: true })).toEqual(failed)
  getSession.mockRejectedValueOnce(broken)
  expect(await send({ answers: { 0: 'what I chose' } })).toEqual(failed)
  service.wordMeaning.mockRejectedValueOnce(broken)
  expect((await GET(new Request('http://localhost/x'), { params: Promise.resolve({ slug: 'kalt' }) })).status).toBe(500)
  service.items.begin.mockRejectedValueOnce(broken)
  expect(await beginReading(21, 'practice', 'en')).toEqual({ kind: 'failed' })

  expect(log.mock.calls).toEqual([
    ['Answers to a reading task could not be kept (08006).'],
    ['Answers to a reading task could not be kept (08006).'],
    ['Answers to a reading task could not be kept (08006).'],
    ['Answers to a reading task could not be kept (08006).'],
    ['The meaning of a word could not be read (08006).'],
    ['A reading task could not begin (08006).'],
  ])
})

test('a word that has no page has no meaning', async () => {
  service.wordMeaning.mockResolvedValueOnce({ headword: 'kalt' }).mockResolvedValueOnce(null)
  const word = async () => (await GET(new Request('http://localhost/x'), { params: Promise.resolve({ slug: 'kalt' }) })).json()
  expect(await word()).toEqual({ headword: 'kalt' })
  expect(await word()).toBeNull()
})
