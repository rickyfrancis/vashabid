// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { z } from 'zod'

import { noTokens, type ProviderRequest } from '../provider'
import { anthropicServer, message, problem, type AnthropicServer } from '../test-support/anthropic-server'
import { purposes } from '../types'
import { AnthropicProvider } from './adapter'

const key = 'sk-ant-test-4711'
const request: ProviderRequest = {
  instructions: 'Grade the text.',
  messages: [{ from: 'learner', parts: ['Mein geheimer Text.'] }],
  purpose: 'grading',
}

describe('what Anthropic is asked', () => {
  let server: AnthropicServer
  const send = (changes: Partial<ProviderRequest> = {}, models = {}) =>
    new AnthropicProvider({ apiKey: key, baseURL: server.baseURL, models }).prepare({ ...request, ...changes }).send(new AbortController().signal)

  beforeEach(async () => {
    server = await anthropicServer()
  })
  afterEach(() => server.close())

  test('is the model and effort of the purpose, with room for thinking', async () => {
    for (const purpose of purposes) await send({ purpose })

    expect(server.requests.map(({ body }) => [body.model, body.output_config, Number(body.max_tokens) >= 4_000])).toEqual([
      ['claude-opus-5-5', { effort: 'medium' }, true],
      ['claude-opus-5-5', { effort: 'medium' }, true],
      ['claude-sonnet-5-5', { effort: 'medium' }, true],
      ['claude-sonnet-5-5', { effort: 'low' }, true],
    ])
  })

  test('is another model where a setting names one', async () => {
    await send({ purpose: 'grading' }, { grading: 'claude-sonnet-5-5' })
    await send({ purpose: 'handwriting' }, { grading: 'claude-sonnet-5-5' })

    expect(server.requests.map(({ body }) => body.model)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5'])
  })

  test('keeps to what these models accept: nothing but the fields meant, and no other model for a refusal', async () => {
    await send({ schema: z.object({ points: z.number().min(0).max(20) }) })

    const [{ body, headers, path }] = server.requests
    expect(path).toBe('/v1/messages')
    expect(headers.authorization).toBe(`Bearer ${key}`)
    expect(headers['anthropic-beta']).toBeUndefined()
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'system'])
    expect(body.output_config).toMatchObject({ effort: 'medium', format: { type: 'json_schema' } })
  })

  test('has the fixed instructions marked for the cache, and nothing else', async () => {
    await send()

    const { body } = server.requests[0]
    expect(body.system).toEqual([{ cache_control: { type: 'ephemeral' }, text: 'Grade the text.', type: 'text' }])
    expect(JSON.stringify(body.messages)).not.toContain('cache_control')
  })
})

describe('what an answer of Anthropic costs', () => {
  let server: AnthropicServer
  const provider = (models = {}) => new AnthropicProvider({ apiKey: key, baseURL: server.baseURL, models })
  const signal = new AbortController().signal

  beforeEach(async () => {
    server = await anthropicServer()
  })
  afterEach(() => server.close())

  test.each([
    // 1,000 × $4 + 2,000 × $5 + 10,000 × $0.20 + 500 × $20, for a million each
    ['grading', 0.026],
    // 1,000 × $2 + 2,000 × $2.50 + 10,000 × $0.10 + 500 × $10
    ['explanation', 0.013],
  ] as const)('is worked out from the prices of the model for %s', async (purpose, costUsd) => {
    const usage = { cache_creation_input_tokens: 2_000, cache_read_input_tokens: 10_000, input_tokens: 1_000, output_tokens: 500 }
    server.reply(message('Gut.', { usage }))

    const answer = await provider().prepare({ ...request, purpose }).send(signal)

    expect(answer).toMatchObject({ costUsd, tokens: { cacheRead: 10_000, cacheWrite: 2_000, input: 1_000, output: 500 } })
  })

  test('is never more than was said before, also in Bangla and with pictures', () => {
    const text = 'আমি গতকাল বাজারে গিয়েছিলাম। '.repeat(50)
    const image = { image: new Uint8Array(3_000_000), type: 'image/jpeg' } as const
    const most = (parts: ProviderRequest['messages'][number]['parts']) =>
      provider().prepare({ ...request, messages: [{ from: 'learner', parts }] }).maxCostUsd

    // 16,000 tokens of output at $20 a million
    expect(most([''])).toBeGreaterThan(0.32)
    expect(most([''])).toBeLessThan(0.34)
    // A token for each byte, written to the cache at $5 a million
    expect(most([text]) - most([''])).toBeCloseTo((Buffer.byteLength(text) * 5) / 1_000_000, 5)
    // The most a picture can have on these models is 4,784 tokens
    expect(most([image, image]) - most([])).toBeCloseTo((2 * 4_784 * 5) / 1_000_000, 4)
  })

  test('counts once when a request had to be repeated', async () => {
    server.reply(problem(529, 'overloaded_error'), problem(500, 'api_error'), message('Gut.'))

    const answer = await provider().prepare(request).send(signal)

    expect(server.requests).toHaveLength(3)
    // 40 × $4 + 25 × $20
    expect(answer).toMatchObject({ costUsd: 0.00066, outcome: 'answered' })
  })

  test.each([
    ['of an error of the server', problem(500, 'api_error')],
    ['of a request it does not accept', problem(400, 'invalid_request_error')],
    ['of an account without money', problem(402, 'billing_error')],
  ])('is nothing because %s', async (_, reply) => {
    server.reply(reply)

    expect(await provider().prepare(request).send(signal)).toMatchObject({ costUsd: 0, outcome: 'failed', tokens: noTokens })
  })

  test('is nothing when Anthropic could not be reached, and the most when the connection broke off', async () => {
    const prepared = provider().prepare(request)
    server.reply('hang up')
    expect(await prepared.send(signal)).toMatchObject({ costUsd: prepared.maxCostUsd, outcome: 'failed' })

    await server.close()
    expect(await prepared.send(signal)).toMatchObject({ costUsd: 0, outcome: 'failed' })
  }, 20_000)

  test('is there for an answer without text, which is a failure', async () => {
    server.reply(message(' '))

    expect(await provider().prepare(request).send(signal)).toMatchObject({ costUsd: 0.00066, outcome: 'failed', text: '' })
  })
})

describe('the key and the text of the learner', () => {
  test('are in no log line and in nothing the adapter gives back, whatever happens', async () => {
    const said: unknown[] = []
    for (const method of ['debug', 'error', 'info', 'log', 'warn'] as const) vi.spyOn(console, method).mockImplementation((...line) => void said.push(line))
    vi.stubEnv('ANTHROPIC_LOG', 'debug')
    const server = await anthropicServer()
    const prepared = new AnthropicProvider({ apiKey: key, baseURL: server.baseURL, models: {} }).prepare(request)
    const answers = []

    for (const reply of [
      problem(401, 'authentication_error', `invalid x-api-key: ${key}`),
      problem(400, 'invalid_request_error', 'messages: Mein geheimer Text.'),
      problem(429, 'rate_limit_error', key),
      message('', { stop_reason: key }),
    ]) {
      server.reply(reply)
      answers.push(await prepared.send(new AbortController().signal))
    }
    await server.close()
    answers.push(await prepared.send(new AbortController().signal))
    vi.unstubAllEnvs()

    expect(answers).toHaveLength(5)
    expect(answers.map(({ detail }) => detail)).toEqual(expect.arrayContaining(['401 authentication_error req_1']))
    expect(JSON.stringify([said, answers])).not.toMatch(/4711|geheim/)
  }, 20_000)
})
