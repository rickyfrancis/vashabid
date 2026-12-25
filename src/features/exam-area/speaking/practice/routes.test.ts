// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { tone } from '@/features/voice-samples/test-support/tones'
import { accountMarker } from '@/features/installable-app/account-marker'
import { answerRecordingSound, answerSpeakingRequest, receiveRecording } from './routes'

const { getSession, service, speakingPracticeFor } = vi.hoisted(() => {
  const service = {
    begin: vi.fn(),
    correct: vi.fn(),
    gradeAgain: vi.fn(),
    handIn: vi.fn(),
    offer: vi.fn(),
    open: vi.fn(),
    record: vi.fn(),
    sound: vi.fn(),
    transcribeAgain: vi.fn(),
  }
  return { getSession: vi.fn(), service, speakingPracticeFor: vi.fn(() => service) }
})
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./service', () => ({ speakingPracticeFor }))

const user = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' }
const ADDRESS = 'http://localhost/en/exams/dtz-b1/practise/speaking'
const ask = async (body: object) => {
  const response = await answerSpeakingRequest(
    new Request(`${ADDRESS}/requests`, { body: JSON.stringify({ account: 7, ...body }), headers: { 'Content-Type': 'application/json' }, method: 'POST' }),
  )
  return { body: await response.json(), cache: response.headers.get('cache-control'), status: response.status }
}
const upload = (bytes = tone('webm'), facts: Record<string, string> = {}, type = 'application/octet-stream') =>
  receiveRecording(
    new Request(`${ADDRESS}/recordings?${new URLSearchParams({ answer: '3', index: '0', kind: 'step', seconds: '4', size: String(bytes.length), take: 't-1', ...facts })}`, {
      body: new Uint8Array(bytes),
      headers: { 'content-type': type },
      method: 'POST',
    }),
  )

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user })
  service.open.mockResolvedValue({ task: { id: 9 } })
})

test('asks the service, and answers with the page as it is now, privately', async () => {
  service.correct.mockResolvedValue({ kind: 'saved' })
  expect(await ask({ sent: { base: null, recording: 4, revision: 'r', text: 'Hallo' }, what: 'correct' })).toEqual({ body: { kind: 'saved' }, cache: 'private, no-store', status: 200 })
  expect(service.correct).toHaveBeenCalledWith({ base: null, recording: 4, revision: 'r', text: 'Hallo' })
  service.handIn.mockResolvedValue({ kind: 'handed-in' })
  expect(await ask({ answer: 3, task: 9, what: 'hand-in' })).toMatchObject({ body: { kind: 'handed-in', view: { task: { id: 9 } } } })
  expect(await ask({ task: 9, what: 'read' })).toMatchObject({ body: { task: { id: 9 } } })
  for (const what of ['begin', 'transcribe-again', 'grade-again']) await ask({ answer: 3, recording: 4, task: 9, what })
  expect(service.begin).toHaveBeenCalledWith(9, { mock: undefined })
  // The task of a mock exam done alone (#151).
  await ask({ mock: 5, task: 9, what: 'read' })
  expect(service.open).toHaveBeenLastCalledWith(9, { mock: 5 })
  expect(service.transcribeAgain).toHaveBeenCalledWith(4)
  expect(service.gradeAgain).toHaveBeenCalledWith(3)
})

test('a request without what it needs is a bad request, not a failure of the server (fix 1)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const asked of [{ what: 'correct' }, { sent: null, what: 'correct' }, { sent: 'text', what: 'correct' }]) {
    expect(await ask(asked)).toEqual({ body: {}, cache: 'private, no-store', status: 400 })
  }
  expect(service.correct).not.toHaveBeenCalled()
})

test('does nothing for an account without the exam area, or another one', async () => {
  getSession.mockResolvedValue({ profile: null, user: { ...user, exams: [] } })
  expect(await ask({ task: 9, what: 'read' })).toMatchObject({ body: { refused: 'switched-off' }, status: 404 })
  getSession.mockResolvedValue({ profile: null, user })
  expect(await ask({ account: 8, task: 9, what: 'read' })).toMatchObject({ body: { refused: 'other-account' }, status: 404 })
  expect(speakingPracticeFor).not.toHaveBeenCalled()
})

test('takes a recording as sound with its facts in the address, for the signed-in learner', async () => {
  service.record.mockResolvedValue({ id: 5, kind: 'recorded' })
  const answer = await upload(tone('webm'), { seconds: '4.5' })
  expect([answer.status, await answer.json(), answer.headers.get('cache-control')]).toEqual([201, { id: 5, kind: 'recorded' }, 'private, no-store'])
  expect(service.record).toHaveBeenCalledWith({ answer: 3, bytes: expect.any(Buffer), index: 0, kind: 'step', seconds: 4.5, take: 't-1' })
  expect(speakingPracticeFor).toHaveBeenCalledWith(user)
})

test('takes nothing else, nothing too large, and no half recording', async () => {
  expect((await upload(tone('webm'), {}, 'text/plain')).status).toBe(415)
  expect((await upload(tone('webm'), { size: String(11 * 1024 * 1024) })).status).toBe(413)
  expect((await upload(tone('webm'), { size: '10' })).status).toBe(400)
  expect((await upload(tone('webm'), { kind: 'other' })).status).toBe(400)
  expect((await upload(tone('webm'), { index: '0x1' })).status).toBe(400)
  service.record.mockResolvedValue({ kind: 'refused', reason: 'not-audio' })
  expect((await upload()).status).toBe(415)
  getSession.mockResolvedValue({ profile: null, user: { ...user, exams: [] } })
  expect((await upload()).status).toBe(404)
  getSession.mockResolvedValue(null)
  expect((await upload()).status).toBe(404)
  expect(service.record).toHaveBeenCalledTimes(1)
})

test('one recording of an account at a time', async () => {
  let done = () => {}
  service.record.mockReturnValueOnce(new Promise((resolve) => (done = () => resolve({ id: 5, kind: 'recorded' }))))
  const first = upload()
  await vi.waitFor(() => expect(service.record).toHaveBeenCalled())
  expect((await upload()).status).toBe(429)
  done()
  expect((await first).status).toBe(201)
})

test('at most 60 recordings an hour of an account, and 20 transcriptions asked for again (fix 1)', async () => {
  const of = (id: number) => getSession.mockResolvedValue({ profile: null, user: { ...user, id } })
  of(70)
  service.record.mockResolvedValue({ id: 5, kind: 'recorded' })
  for (let sent = 0; sent < 60; sent += 1) expect((await upload()).status).toBe(201)
  const refused = await upload()
  expect([refused.status, await refused.json(), refused.headers.get('cache-control')]).toEqual([429, { kind: 'refused', reason: 'too-many' }, 'private, no-store'])
  expect(service.record).toHaveBeenCalledTimes(60)
  // Not for somebody else.
  of(71)
  expect((await upload()).status).toBe(201)

  of(70)
  service.transcribeAgain.mockResolvedValue(true)
  for (let asked = 0; asked < 20; asked += 1) expect((await ask({ account: 70, recording: 4, task: 9, what: 'transcribe-again' })).status).toBe(200)
  expect(await ask({ account: 70, recording: 4, task: 9, what: 'transcribe-again' })).toEqual({ body: { refused: 'too-many' }, cache: 'private, no-store', status: 429 })
  expect(service.transcribeAgain).toHaveBeenCalledTimes(20)
})

test('only a transcription that is put back counts against the hour (fix 2)', async () => {
  getSession.mockResolvedValue({ profile: null, user: { ...user, id: 72 } })
  const again = () => ask({ account: 72, recording: 4, task: 9, what: 'transcribe-again' })
  // Not failed, or not the learner's: nothing is put back, nothing counted.
  service.transcribeAgain.mockResolvedValue(false)
  for (let asked = 0; asked < 25; asked += 1) expect((await again()).status).toBe(200)
  service.transcribeAgain.mockResolvedValue(true)
  for (let asked = 0; asked < 20; asked += 1) expect((await again()).status).toBe(200)
  expect((await again()).status).toBe(429)
})

test('the sound only to its learner, also in parts', async () => {
  const bytes = tone('webm')
  service.sound.mockResolvedValue({ bytes, type: 'audio/webm' })
  const whole = await answerRecordingSound(new Request(`${ADDRESS}/recordings/4`), '4')
  expect([whole.status, whole.headers.get('content-type'), whole.headers.get('cache-control')]).toEqual([200, 'audio/webm', 'private, no-store'])
  expect(service.sound).toHaveBeenCalledWith(4)
  const part = await answerRecordingSound(new Request(`${ADDRESS}/recordings/4`, { headers: { range: 'bytes=0-9' } }), '4')
  expect([part.status, (await part.arrayBuffer()).byteLength]).toEqual([206, 10])
  service.sound.mockResolvedValue(null)
  expect((await answerRecordingSound(new Request(`${ADDRESS}/recordings/4`), '4')).status).toBe(404)
  expect((await answerRecordingSound(new Request(`${ADDRESS}/recordings/x`), 'x')).status).toBe(404)
  getSession.mockResolvedValue(null)
  expect((await answerRecordingSound(new Request(`${ADDRESS}/recordings/4`), '4')).status).toBe(404)
})

test('a recording that waited for one account is not taken in the session of another (#169)', async () => {
  vi.stubEnv('PAYLOAD_SECRET', 'a-secret-for-the-test')
  const send = (marker: string) =>
    receiveRecording(
      new Request(`${ADDRESS}/recordings?answer=3&index=0&kind=step&seconds=4&size=3&take=t-1`, {
        body: new Uint8Array(3),
        headers: { 'content-type': 'application/octet-stream', 'x-vb-account': marker },
        method: 'POST',
      }),
    )
  const refused = await send(accountMarker(8))
  expect(refused.status).toBe(409)
  expect(await refused.json()).toEqual({ kind: 'refused', reason: 'other-account' })
  expect(service.record).not.toHaveBeenCalled()

  service.record.mockResolvedValue({ kind: 'recorded' })
  expect((await send(accountMarker(7))).status).toBe(201)
  vi.unstubAllEnvs()
})
