// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { answerPhoto, MAX_PHOTOS_PER_HOUR, receivePhoto } from './routes'

const { getSession, service, writingServiceFor } = vi.hoisted(() => {
  const service = { addPhoto: vi.fn(), photo: vi.fn() }
  return { getSession: vi.fn(), service, writingServiceFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('../service', () => ({ writingServiceFor }))

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' }
const ADDRESS = 'http://localhost/en/exams/dtz-b1/practise/writing'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])

const upload = (bytes = JPEG, facts: Record<string, string> = {}, type = 'application/octet-stream') =>
  receivePhoto(
    new Request(`${ADDRESS}/photos?${new URLSearchParams({ letter: '3', size: String(bytes.length), take: 't-1', ...facts })}`, {
      body: new Uint8Array(bytes),
      headers: { 'content-type': type },
      method: 'POST',
    }),
  )
const as = (id: number, exams = ['dtz-b1']) => getSession.mockResolvedValue({ profile: null, user: { ...user, exams, id } })

beforeEach(() => {
  vi.clearAllMocks()
  as(7)
})

test('takes a photo with its facts in the address, for the signed-in learner, privately', async () => {
  service.addPhoto.mockResolvedValue({ id: 5, kind: 'added' })
  const answer = await upload()
  expect([answer.status, await answer.json(), answer.headers.get('cache-control')]).toEqual([201, { id: 5, kind: 'added' }, 'private, no-store'])
  expect(service.addPhoto).toHaveBeenCalledWith({ bytes: expect.any(Buffer), letter: 3, take: 't-1' })
  expect(writingServiceFor).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }))
})

test('takes nothing else, nothing too large, no half photo, and says plainly why not', async () => {
  expect((await upload(JPEG, {}, 'multipart/form-data')).status).toBe(415)
  expect((await upload(JPEG, { size: String(11_000_000) })).status).toBe(413)
  expect((await upload(JPEG, { size: '3' })).status).toBe(400)
  expect((await upload(JPEG, { letter: 'x' })).status).toBe(400)
  service.addPhoto.mockResolvedValue({ kind: 'refused', reason: 'heic' })
  const heic = await upload()
  expect([heic.status, await heic.json()]).toEqual([415, { kind: 'refused', reason: 'heic' }])
  service.addPhoto.mockResolvedValue({ kind: 'refused', reason: 'full' })
  expect((await upload()).status).toBe(409)
  as(7, [])
  expect((await upload()).status).toBe(404)
  getSession.mockResolvedValue(null)
  expect((await upload()).status).toBe(404)
  expect(service.addPhoto).toHaveBeenCalledTimes(2)
})

test('a photo the server was too busy for does not count among those of the hour (fix 2)', async () => {
  as(72)
  service.addPhoto.mockResolvedValue({ kind: 'refused', reason: 'busy' })
  for (let sent = 0; sent < MAX_PHOTOS_PER_HOUR + 2; sent += 1) {
    const busy = await upload()
    expect([busy.status, await busy.json()]).toEqual([503, { kind: 'refused', reason: 'busy' }])
  }
  service.addPhoto.mockResolvedValue({ id: 5, kind: 'added' })
  expect((await upload()).status).toBe(201)
})

test('one photo of an account at a time, and at most so many an hour', async () => {
  let done = () => {}
  service.addPhoto.mockReturnValueOnce(new Promise((resolve) => (done = () => resolve({ id: 5, kind: 'added' }))))
  const first = upload()
  await vi.waitFor(() => expect(service.addPhoto).toHaveBeenCalled())
  expect((await upload()).status).toBe(429)
  done()
  expect((await first).status).toBe(201)

  as(70)
  service.addPhoto.mockResolvedValue({ id: 5, kind: 'added' })
  for (let sent = 0; sent < MAX_PHOTOS_PER_HOUR; sent += 1) expect((await upload()).status).toBe(201)
  const refused = await upload()
  expect([refused.status, await refused.json()]).toEqual([429, { kind: 'refused', reason: 'too-many' }])
  as(71)
  expect((await upload()).status).toBe(201)
})

test('shows a photo only to its learner, with a text that says it is private', async () => {
  service.photo.mockResolvedValue(JPEG)
  const shown = await answerPhoto('4')
  expect([shown.status, shown.headers.get('content-type'), shown.headers.get('cache-control')]).toEqual([200, 'image/jpeg', 'private, no-store'])
  expect(Buffer.from(await shown.arrayBuffer())).toEqual(JPEG)
  expect(service.photo).toHaveBeenCalledWith(4)
  service.photo.mockResolvedValue(null)
  expect((await answerPhoto('4')).status).toBe(404)
  expect((await answerPhoto('x')).status).toBe(404)
  as(7, [])
  expect((await answerPhoto('4')).status).toBe(404)
  getSession.mockResolvedValue(null)
  expect((await answerPhoto('4')).status).toBe(404)
})

/** A body that arrives in pieces, without a length: as a chunked request sends it. */
function streamed(pieces: number, pieceBytes: number) {
  let sent = 0
  const pulled = vi.fn()
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled()
      if (sent === pieces) return controller.close()
      sent += 1
      controller.enqueue(new Uint8Array(pieceBytes))
    },
  })
  return { body, pulled }
}

test('reads a body without a length only up to the limit, and stops reading there (review 1)', async () => {
  const { body, pulled } = streamed(100, 1_000_000)
  const answer = await receivePhoto(
    new Request(`${ADDRESS}/photos?letter=3&size=5000000&take=t-1`, {
      body,
      duplex: 'half',
      headers: { 'content-type': 'application/octet-stream' },
      method: 'POST',
    } as RequestInit),
  )
  expect(answer.status).toBe(400)
  expect(pulled.mock.calls.length).toBeLessThan(10)
  expect(service.addPhoto).not.toHaveBeenCalled()
})

test('logs only the kind of an error, never its message, and answers plainly (review 1)', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const secret = 'Failed query: insert … params: 3f2a-photo.jpg,t-1'
  service.addPhoto.mockRejectedValue(new Error(secret))
  const failed = await upload()
  expect([failed.status, await failed.json(), failed.headers.get('cache-control')]).toEqual([500, { kind: 'refused', reason: 'failed' }, 'private, no-store'])
  service.photo.mockRejectedValue(Object.assign(new Error(`EACCES: /media/letter-photos/3f2a-photo.jpg`), { code: 'EACCES' }))
  expect((await answerPhoto('4')).status).toBe(500)
  expect(JSON.stringify(logged.mock.calls)).not.toContain('3f2a-photo.jpg')
  expect(logged).toHaveBeenCalledTimes(2)
  logged.mockRestore()
})
