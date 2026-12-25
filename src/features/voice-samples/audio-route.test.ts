// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { answerSound, receiveSample, type Visitor } from './audio-route'
import { VoiceSampleFiles } from './files'
import { VoiceSampleService } from './service'
import { InMemoryVoiceSamples } from './test-support/in-memory'
import { tone } from './test-support/tones'

const learner: Visitor = { admin: false, id: 7, mayRecord: true }
const admin: Visitor = { admin: true, id: 1, mayRecord: false }
const ADDRESS = 'https://learn.example.com/en/exams/dtz-b1/voice-samples/audio'

let folder: string
let rows: InMemoryVoiceSamples
let service: VoiceSampleService

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'vashabid-voice-'))
  rows = new InMemoryVoiceSamples()
  service = new VoiceSampleService(rows, new VoiceSampleFiles(folder))
})
afterEach(() => rm(folder, { force: true, recursive: true }))

function upload(bytes = tone('webm'), facts: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const query = new URLSearchParams({ agreed: 'yes', agreedAt: new Date().toISOString(), seconds: '61', size: String(bytes.length), step: 'read-aloud', ...facts })
  return new Request(`${ADDRESS}?${query}`, {
    body: new Uint8Array(bytes),
    headers: { 'content-type': 'application/octet-stream', ...headers },
    method: 'POST',
  })
}
const receive = async (request: Request, from: null | Visitor = learner) => {
  const answer = await receiveSample(request, from, service)
  return { body: await answer.json().catch(() => null), status: answer.status }
}
const listen = (id: string, range?: string, from: null | Visitor = learner) =>
  answerSound(new Request(`${ADDRESS}/${id}`, { headers: range ? { range } : {} }), id, from, service)

describe('sending a sample', () => {
  test('answers the sample as the page shows it', async () => {
    expect(await receive(upload())).toEqual({
      body: { sample: { id: 1, keptUntil: expect.any(String), seconds: 61, sentAt: expect.any(String), step: 'read-aloud' } },
      status: 201,
    })
  })

  test.each([
    ['a visitor', null],
    ['an account without the feature', { ...learner, mayRecord: false }],
    ['an admin without the feature', admin],
  ])('is not there for %s', async (_, from) => {
    const answer = await receive(upload(), from)
    expect(answer.status).toBe(404)
    // Who is signed in learns that it is not their session: an admin can switch the page off meanwhile.
    expect(answer.body).toEqual(from && { reason: 'switched-off' })
    expect(rows.rows).toEqual([])
  })

  test('keeps when the learner agreed', async () => {
    const agreedAt = new Date(Date.now() - 60_000).toISOString()
    await receive(upload(undefined, { agreedAt }))
    expect(rows.rows[0].agreedAt.toISOString()).toBe(agreedAt)
  })

  test('is taken one at a time from an account, and again when that one is over, also when it broke', async () => {
    let end = () => {}
    const slow = (broken = false) =>
      Object.assign(upload(), {
        arrayBuffer: () =>
          new Promise<ArrayBuffer>((resolve, reject) => {
            end = () => (broken ? reject(new Error('aborted')) : resolve(new Uint8Array(tone('webm')).buffer))
          }),
      })
    for (const broken of [true, false]) {
      const first = receive(slow(broken))
      expect(await receive(upload())).toEqual({ body: { reason: 'still-sending' }, status: 429 })
      expect((await receive(upload(), { ...learner, id: 8 })).status).toBe(201)
      end()
      expect((await first).status).toBe(broken ? 400 : 201)
    }
    expect((await receive(upload())).status).toBe(201)
  })

  test.each([
    ['without the agreement', upload(undefined, { agreed: '' }), 400, 'not-agreed'],
    ['when nobody says since when', upload(undefined, { agreedAt: '' }), 400, 'not-agreed'],
    ['that is too long', upload(undefined, { seconds: '200' }), 400, 'too-long'],
    ['without a length', upload(undefined, { seconds: '' }), 400, 'invalid'],
    ['that is no recording', upload(Buffer.from('<!doctype html>')), 415, 'not-audio'],
    // Next.js cuts a body the proxy sees at 10 MB.
    ['over 10 MB, cut on the way', upload(undefined, { size: String(10 * 1024 * 1024 + 1) }), 413, 'too-large'],
    ['over 10 MB by its header', upload(undefined, {}, { 'content-length': String(10 * 1024 * 1024 + 1) }), 413, 'too-large'],
    ['that did not arrive whole', upload(undefined, { size: '5000' }), 400, 'incomplete'],
    // Another site can make a browser send a form, but not this type.
    ['sent as a form', upload(undefined, {}, { 'content-type': 'text/plain' }), 415, 'invalid'],
  ])('is refused %s', async (_, request, status, reason) => {
    expect(await receive(request)).toEqual({ body: { reason }, status })
    expect(rows.rows).toEqual([])
  })
})

test('an account whose recording could not be kept can send again', async () => {
  vi.spyOn(service, 'send').mockRejectedValueOnce(new Error('the disk is full'))
  await expect(receive(upload())).rejects.toThrow('the disk is full')
  expect((await receive(upload())).status).toBe(201)
})

describe('the sound of a sample', () => {
  beforeEach(async () => {
    await receive(upload())
  })

  test('is sent whole, privately, under its own type', async () => {
    const answer = await listen('1')
    expect(answer.status).toBe(200)
    expect(Object.fromEntries(answer.headers)).toEqual({
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-store',
      // Opened by itself it is a file: the page's player does not mind.
      'content-disposition': 'attachment; filename="voice-sample-1-read-aloud.webm"',
      'content-type': 'audio/webm',
    })
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(tone('webm'))
  })

  // Safari plays nothing from a server that does not answer these; it asks for two bytes first.
  test.each([
    ['bytes=0-1', 0, 1],
    ['bytes=0-', 0, 1651],
    ['bytes=1000-', 1000, 1651],
    ['bytes=1000-9999', 1000, 1651],
    ['bytes=-100', 1552, 1651],
    ['bytes=-9999', 0, 1651],
  ])('is sent in parts: %s', async (range, start, end) => {
    const answer = await listen('1', range)
    expect(answer.status).toBe(206)
    expect(answer.headers.get('content-range')).toBe(`bytes ${start}-${end}/1652`)
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(tone('webm').subarray(start, end + 1))
  })

  test.each(['bytes=1652-', 'bytes=-0'])('has no part %s', async (range) => {
    const answer = await listen('1', range)
    expect(answer.status).toBe(416)
    expect(answer.headers.get('content-range')).toBe('bytes */1652')
  })

  test.each(['bytes=5-2', 'bytes=0-1,4-5', 'lines=1-2', 'bytes=-'])('is sent whole for a range it does not know: %s', async (range) => {
    expect((await listen('1', range)).status).toBe(200)
  })

  test('is for its learner and admins; for everybody else there is none', async () => {
    expect((await listen('1', undefined, admin)).status).toBe(200)
    for (const from of [null, { ...learner, id: 8 }, { ...learner, mayRecord: false }]) {
      expect((await listen('1', undefined, from)).status).toBe(404)
    }
    for (const id of ['2', '0', '1.0', '1e0', 'one', '', '99999999999']) expect((await listen(id)).status, id).toBe(404)
  })
})
