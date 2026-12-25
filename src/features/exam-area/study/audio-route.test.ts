// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { GET } from '../../../../app/(frontend)/[locale]/exams/dtz-b1/practise/learning/writing/letters/[key]/audio/[sentence]/route'

const { getSession, studyLetter } = vi.hoisted(() => ({ getSession: vi.fn(), studyLetter: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/lib/payload/getPayload', () => ({ getPayloadClient: async () => ({}) }))
// Only the letter: the phrases of the page are not looked up for a sound.
vi.mock('@/features/exam/study', () => ({ studyLetter }))

/** The recording of one sentence of a study letter (#197): for accounts with the exam feature only. */
const learner = { profile: null, user: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' } }
const sentence = (id: string, audio?: string) => ({ audio, bangla: 'x', english: 'x', german: 'x', id })
const letter = {
  closing: [sentence('closing-1')],
  greeting: sentence('greeting', 'greet.mp3'),
  opening: [sentence('opening-1', 'gone.mp3')],
  sections: [{ a2: [sentence('p1-a2-1', 'a2.mp3')], sentences: [sentence('p1-1', '../greet.mp3')] }],
  signOff: sentence('sign-off'),
}

let media: string
const mediaDirBefore = process.env.MEDIA_DIR
beforeAll(() => {
  media = mkdtempSync(path.join(tmpdir(), 'vashabid-study-audio-'))
  process.env.MEDIA_DIR = media
  mkdirSync(path.join(media, 'exam-audio'))
  writeFileSync(path.join(media, 'exam-audio', 'greet.mp3'), 'ID3 greeting')
  writeFileSync(path.join(media, 'exam-audio', 'a2.mp3'), 'ID3 a2')
  writeFileSync(path.join(media, 'greet.mp3'), 'not from the audio folder')
})
afterAll(() => {
  if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
  else process.env.MEDIA_DIR = mediaDirBefore
  rmSync(media, { force: true, recursive: true })
})
beforeEach(() => {
  getSession.mockReset().mockResolvedValue(learner)
  studyLetter.mockReset().mockImplementation(async (_payload, key) => (key === 'heizung' ? letter : null))
})

const get = async (id: string, { headers = {}, key = 'heizung' }: { headers?: Record<string, string>; key?: string } = {}) => {
  const response = await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ key, sentence: id }) })
  return {
    body: Buffer.from(await response.arrayBuffer()).toString(),
    caches: response.headers.get('cache-control'),
    range: response.headers.get('content-range'),
    status: response.status,
    type: response.headers.get('content-type'),
  }
}

test('gives the sentence’s recording, private and never stored on the way', async () => {
  expect(await get('greeting')).toEqual({ body: 'ID3 greeting', caches: 'private, no-store', range: null, status: 200, type: 'audio/mpeg' })
  expect((await get('p1-a2-1')).body).toBe('ID3 a2')
})

test.each([
  ['signed out', null],
  ['without the exam feature', { ...learner, user: { ...learner.user, exams: [] } }],
  ['switched off', { ...learner, user: { ...learner.user, accountStatus: 'disabled' } }],
])('finds nothing for somebody %s', async (_, session) => {
  getSession.mockResolvedValue(session)
  expect((await get('greeting')).status).toBe(404)
  expect(studyLetter).not.toHaveBeenCalled()
})

test('finds nothing for a letter or sentence that is not given, a sentence without recording, or a file that is gone', async () => {
  for (const id of ['nobody', 'closing-1', 'opening-1']) expect((await get(id)).status).toBe(404)
  expect((await get('greeting', { key: 'other' })).status).toBe(404)
})

test('keeps to the audio folder, whatever name a letter holds', async () => {
  expect((await get('p1-1')).body).toBe('ID3 greeting')
})

// Safari plays a recording only from a server that answers with parts of it.
test('answers with the part that is asked for', async () => {
  expect(await get('greeting', { headers: { range: 'bytes=0-2' } })).toMatchObject({ body: 'ID3', range: 'bytes 0-2/12', status: 206 })
  expect(await get('greeting', { headers: { range: 'bytes=4-' } })).toMatchObject({ body: 'greeting', range: 'bytes 4-11/12', status: 206 })
  expect(await get('greeting', { headers: { range: 'bytes=-3' } })).toMatchObject({ body: 'ing', range: 'bytes 9-11/12', status: 206 })
  expect(await get('greeting', { headers: { range: 'bytes=4-99' } })).toMatchObject({ body: 'greeting', status: 206 })
  expect(await get('greeting', { headers: { range: 'bytes=20-' } })).toMatchObject({ range: 'bytes */12', status: 416 })
  // A range that runs backwards is no range: the whole file.
  expect(await get('greeting', { headers: { range: 'bytes=5-2' } })).toMatchObject({ body: 'ID3 greeting', range: null, status: 200 })
  expect(await get('greeting', { headers: { range: 'pages=1' } })).toMatchObject({ body: 'ID3 greeting', status: 200 })
})

test('says nothing of an error but its kind', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  studyLetter.mockRejectedValue(new Error('secret text'))
  expect((await get('greeting')).status).toBe(500)
  expect(log.mock.calls.flat().join(' ')).not.toContain('secret text')
  log.mockRestore()
})
