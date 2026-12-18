// @vitest-environment node
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, test } from 'vitest'

import { HttpSpeechToText } from './http'

/** A stand-in for the speech service: it answers what a test says, and keeps what it was sent. */
async function standIn(answer: (request: IncomingMessage, body: Buffer, response: ServerResponse) => void) {
  const received: { body: Buffer; path: string; type: string | undefined }[] = []
  const server: Server = createServer((request, response) => {
    const parts: Buffer[] = []
    request.on('data', (part: Buffer) => parts.push(part))
    request.on('end', () => {
      const body = Buffer.concat(parts)
      received.push({ body, path: request.url ?? '', type: request.headers['content-type'] })
      answer(request, body, response)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  servers.push(server)
  return { received, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
})

const json = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

const transcribed = {
  duration: 4.2,
  language_probability: 0.98,
  text: ' Ich heiße Ada. Ich wohne in Kassel.',
  words: [
    { end: 0.5, probability: 0.9, start: 0.1, word: ' Ich' },
    { end: 0.9, probability: 0.9, start: 0.5, word: ' heiße' },
    { end: 1.3, probability: 0.9, start: 0.9, word: ' Ada.' },
  ],
}

describe('the speech service over HTTP', () => {
  test('sends the sound and hears the text, the words with their times, the language probability and the length', async () => {
    const service = await standIn((_request, _body, response) => json(response, 200, transcribed))
    const speech = new HttpSpeechToText(`${service.url}/`)

    const result = await speech.transcribe(new Uint8Array([1, 2, 3]))

    expect(result).toEqual({
      heard: {
        languageProbability: 0.98,
        seconds: 4.2,
        text: 'Ich heiße Ada. Ich wohne in Kassel.',
        words: [
          { end: 0.5, start: 0.1, word: 'Ich' },
          { end: 0.9, start: 0.5, word: 'heiße' },
          { end: 1.3, start: 0.9, word: 'Ada.' },
        ],
      },
      kind: 'heard',
    })
    expect(service.received).toEqual([{ body: Buffer.from([1, 2, 3]), path: '/transcribe', type: 'application/octet-stream' }])
  })

  test('says that the sound is no recording when the service can not read it', async () => {
    const service = await standIn((_request, _body, response) => json(response, 415, { error: 'not-audio' }))
    expect(await new HttpSpeechToText(service.url).transcribe(new Uint8Array([1]))).toEqual({ kind: 'not-audio' })
  })

  test('says that the sound is too long when the service refuses it for its length (fix 1)', async () => {
    const service = await standIn((_request, _body, response) => json(response, 422, { error: 'too-long' }))
    expect(await new HttpSpeechToText(service.url).transcribe(new Uint8Array([1]))).toEqual({ kind: 'too-long' })
  })

  test('says it failed when the service answers with an error or with something else than a transcript', async () => {
    const broken = await standIn((_request, _body, response) => json(response, 500, {}))
    expect(await new HttpSpeechToText(broken.url).transcribe(new Uint8Array([1]))).toEqual({ kind: 'failed' })
    const strange = await standIn((_request, _body, response) => json(response, 200, { text: 5 }))
    expect(await new HttpSpeechToText(strange.url).transcribe(new Uint8Array([1]))).toEqual({ kind: 'failed' })
  })

  test('says it is not available while the model loads or when nobody answers', async () => {
    const loading = await standIn((_request, _body, response) => json(response, 503, { error: 'loading' }))
    expect(await new HttpSpeechToText(loading.url).transcribe(new Uint8Array([1]))).toEqual({ kind: 'not-available' })
    expect(await new HttpSpeechToText('http://127.0.0.1:9').transcribe(new Uint8Array([1]))).toEqual({ kind: 'not-available' })
  })

  test('gives up after its time', async () => {
    const silent = await standIn(() => {})
    const speech = new HttpSpeechToText(silent.url, { patienceMs: 100 })
    expect(await speech.transcribe(new Uint8Array([1]))).toEqual({ kind: 'failed' })
  })
})
