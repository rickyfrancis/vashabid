// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerWritingRequest } from './answer-request'

const { getSession, service, writingServiceFor } = vi.hoisted(() => {
  const service = { begin: vi.fn(), beginSecond: vi.fn(), gradeAgain: vi.fn(), handIn: vi.fn(), open: vi.fn(), enterPoints: vi.fn(), readPhotos: vi.fn(), removePhoto: vi.fn(), typeItself: vi.fn(), save: vi.fn(), writeByHand: vi.fn() }
  return { getSession: vi.fn(), service, writingServiceFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ writingServiceFor }))
const { tickFinished } = vi.hoisted(() => ({ tickFinished: vi.fn(async () => {}) }))
vi.mock('../auto-tick.server', () => ({ tickFinished }))

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' }
const ask = async (body: unknown, type = 'application/json') => {
  const sent = typeof body === 'string' ? body : JSON.stringify({ account: 7, ...(body as object) })
  const response = await answerWritingRequest(new Request('http://localhost/x', { body: sent, headers: { 'Content-Type': type }, method: 'POST' }))
  return { body: await response.json(), status: response.status }
}

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
})

test.each([
  ['an ended session', null, 'signed-out'],
  ['a feature that was switched off', { profile: null, user: { ...user, exams: [] } }, 'switched-off'],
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

test('a letter is written by hand, a photo removed and the photos read, each with the view that follows (#157)', async () => {
  service.open.mockResolvedValue({ mode: 'practice' })
  expect(await ask({ letter: 4, task: 9, what: 'by-hand' })).toEqual({ body: { mode: 'practice' }, status: 200 })
  expect(service.writeByHand).toHaveBeenCalledWith(4)
  expect(await ask({ photo: 5, task: 9, what: 'remove-photo' })).toEqual({ body: { mode: 'practice' }, status: 200 })
  expect(service.removePhoto).toHaveBeenCalledWith(5)
  expect(await ask({ letter: 4, task: 9, what: 'read-photos' })).toEqual({ body: { mode: 'practice' }, status: 200 })
  expect(service.readPhotos).toHaveBeenCalledWith(4)
  expect(await ask({ letter: 4, task: 9, what: 'type-itself' })).toEqual({ body: { mode: 'practice' }, status: 200 })
  expect(service.typeItself).toHaveBeenCalledWith(4)
  expect(service.open).toHaveBeenCalledWith(9)
})

test("a person's points are entered, and the page answers whether they were kept, with the view (#157)", async () => {
  service.open.mockResolvedValue({ mode: 'practice' })
  service.enterPoints.mockResolvedValue(true)
  const entered = { notes: {}, points: { communication: 4, correctness: 1, task: 4, vocabulary: 3 }, role: 'teacher' }
  expect(await ask({ entered, letter: 4, task: 9, what: 'person-points' })).toEqual({ body: { kind: 'saved', view: { mode: 'practice' } }, status: 200 })
  expect(service.enterPoints).toHaveBeenCalledWith(4, entered)
  service.enterPoints.mockResolvedValue(false)
  expect((await ask({ entered, letter: 4, task: 9, what: 'person-points' })).body).toMatchObject({ kind: 'not-taken' })
})

test('asking for the page while a grade is on its way reads nothing of what is practised (#147)', async () => {
  service.open.mockResolvedValue({ mode: 'exam' })
  expect(await ask({ task: 9, what: 'read' })).toEqual({ body: { mode: 'exam' }, status: 200 })
  expect(service.open).toHaveBeenCalledWith(9, { whileGrading: 'skip-practice' })
})

test.each([8, '7', undefined])('does nothing for a page that was made for another account: %j', async (account) => {
  for (const what of ['save', 'read', 'agree']) expect(await ask({ account, provider: 'anthropic', sent: { id: 1 }, what })).toEqual({ body: { refused: 'other-account' }, status: 404 })
  expect(writingServiceFor).not.toHaveBeenCalled()
})

test('an error says nothing of the letter in the log: the database puts every value into its message', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  service.save.mockRejectedValue(new Error('Failed query: UPDATE … params: Sehr geehrte Frau Lorenz, ich bin krank', { cause: { code: '22P05' } }))
  expect(await ask({ sent: {}, what: 'save' })).toEqual({ body: {}, status: 500 })
  expect(logged.mock.calls).toEqual([['A request of a letter page failed (22P05).']])
})

test('takes no body larger than any letter, and reads no more of it than that', async () => {
  const big = JSON.stringify({ account: 7, sent: { letter: { text: 'x'.repeat(70_000) } }, what: 'save' })
  const send = (body: BodyInit, headers: Record<string, string> = {}) =>
    answerWritingRequest(new Request('http://localhost/x', { body, duplex: 'half', headers: { 'Content-Type': 'application/json', ...headers }, method: 'POST' } as RequestInit))
  expect((await send(big, { 'Content-Length': String(big.length) })).status).toBe(413)
  let read = 0
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      read += 16_384
      controller.enqueue(new TextEncoder().encode(' '.repeat(16_384)))
    },
  })
  expect((await send(endless)).status).toBe(413)
  expect(read).toBeLessThan(200_000)
  expect(service.save).not.toHaveBeenCalled()
})

test.each(['text/plain', 'application/x-www-form-urlencoded', 'text/plain; application/json'])('takes no other type, such as the form of another site has: %s', async (type) => {
  expect((await ask({ sent: {}, what: 'save' }, type)).status).toBe(415)
  expect(service.save).not.toHaveBeenCalled()
})

test('an account without AI agrees to nothing', async () => {
  expect((await ask({ provider: 'anthropic', what: 'agree' })).body).toEqual({ kind: 'failed' })
})

test.each([['no JSON'], [{}], [{ what: 'toString' }], [{ what: 'constructor' }]])('refuses what it does not know: %j', async (body) => {
  expect((await ask(body)).status).toBe(400)
})

test("handing a letter in ticks the plan entry of its task, and nothing else does (#170)", async () => {
  service.open.mockResolvedValue({ mode: 'practice' })
  service.handIn.mockResolvedValue({ kind: 'unchanged' })
  await ask({ sent: { id: 1 }, task: 9, what: 'hand-in' })
  service.save.mockResolvedValue({ kind: 'saved' })
  await ask({ sent: { id: 1 }, what: 'save' })
  expect(tickFinished).not.toHaveBeenCalled()

  service.handIn.mockResolvedValue({ kind: 'handed-in' })
  await ask({ sent: { id: 1 }, task: 9, what: 'hand-in' })
  expect(tickFinished).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 7 }), { href: '/exams/dtz-b1/practise/writing/9', kind: 'writing' })
})
