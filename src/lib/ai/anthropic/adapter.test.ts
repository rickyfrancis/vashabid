// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { z } from 'zod'

import { noTokens, type ProviderRequest } from '../provider'
import { anthropicServer, beginning, message, problem, problemInside, type AnthropicServer } from '../test-support/anthropic-server'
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

    expect(server.requests.map(({ body }) => [body.model, body.output_config, body.max_tokens])).toEqual([
      ['claude-opus-5-5', { effort: 'medium' }, 12_000],
      ['claude-opus-5-5', { effort: 'medium' }, 6_000],
      ['claude-sonnet-5-5', { effort: 'medium' }, 8_000],
      // The partner's turn is one or two short sentences: what a learner talks it into stays short too (#155, fix 1).
      ['claude-sonnet-5-5', { effort: 'low' }, 1_000],
    ])
  })

  test('is another model where a setting names one', async () => {
    await send({ purpose: 'grading' }, { grading: 'claude-sonnet-5-5' })
    await send({ purpose: 'handwriting' }, { grading: 'claude-sonnet-5-5' })

    expect(server.requests.map(({ body }) => body.model)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5'])
  })

  test('is the model, effort and room that an offline command asks for, over those of the purpose', async () => {
    await send({ plan: { effort: 'high', maxTokens: 32_000, model: 'claude-sonnet-5-5' } })
    await send({ plan: { maxTokens: 20_000 } })
    expect(server.requests.map(({ body }) => [body.model, body.output_config, body.max_tokens])).toEqual([
      ['claude-sonnet-5-5', { effort: 'high' }, 32_000],
      ['claude-opus-5-5', { effort: 'medium' }, 20_000],
    ])
    expect(() => new AnthropicProvider({ apiKey: key, baseURL: server.baseURL, models: {} }).prepare({ ...request, plan: { model: 'unpriced' } })).toThrow(/No price/)
  })

  test('keeps to what these models accept: nothing but the fields meant, and no other model for a refusal', async () => {
    await send({ schema: z.object({ points: z.number().min(0).max(20) }) })

    const [{ body, headers, path }] = server.requests
    expect(path).toBe('/v1/messages')
    expect(headers.authorization).toBe(`Bearer ${key}`)
    expect(headers['anthropic-beta']).toBeUndefined()
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'stream', 'system'])
    expect(body.output_config).toMatchObject({ effort: 'medium', format: { type: 'json_schema' } })
  })

  test('is nothing that the environment adds', async () => {
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', 'x-from-outside: 1\nauthorization: Bearer another-key')
    await send()
    vi.unstubAllEnvs()

    expect(server.requests[0].headers).not.toHaveProperty('x-from-outside')
    expect(server.requests[0].headers.authorization).toBe(`Bearer ${key}`)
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

    // 12,000 tokens of output at $20 a million
    expect(most(['.'])).toBeGreaterThan(0.24)
    expect(most(['.'])).toBeLessThan(0.26)
    // A token for each byte, written to the cache at $5 a million
    expect(most([text]) - most(['.'])).toBeCloseTo((Buffer.byteLength(text) * 5) / 1_000_000, 4)
    // The most a picture can have on these models is 4,784 tokens
    expect(most(['.', image, image]) - most(['.'])).toBeCloseTo((2 * 4_784 * 5) / 1_000_000, 4)
  })

  test('is nothing for an error, which is not asked about again here: the service does that', async () => {
    for (const [reply, expected] of [
      [problem(529, 'overloaded_error'), { again: {}, outcome: 'busy' }],
      [problem(429, 'rate_limit_error', { headers: { 'retry-after': '7' } }), { again: { afterMs: 7_000 }, outcome: 'busy' }],
      [problem(503, 'api_error', { headers: { 'retry-after': 'soon' } }), { again: {}, outcome: 'failed' }],
      [problem(500, 'api_error', { headers: { 'x-should-retry': 'false' } }), { again: undefined, outcome: 'failed' }],
      [problem(400, 'invalid_request_error'), { again: undefined, outcome: 'failed' }],
      [problem(402, 'billing_error'), { again: undefined, outcome: 'failed' }],
    ] as const) {
      server.reply(reply)
      server.requests.length = 0

      const answer = await provider().prepare(request).send(signal)

      expect(answer).toMatchObject({ costUsd: 0, outcome: expected.outcome, tokens: noTokens })
      expect(answer.again).toEqual(expected.again)
      expect(server.requests).toHaveLength(1)
    }
  })

  test.each([
    ['the month of our tier', problem(429, 'rate_limit_error', { code: 'enforced_spend_limit_reached' })],
    ['our contract', problem(429, 'rate_limit_error', { code: 'contract_spend_limit_reached' })],
    ['the limit we set', problem(400, 'invalid_request_error', { text: 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.' })],
    ['the limit of our workspace', problem(400, 'invalid_request_error', { text: 'You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.' })],
  ])('is nothing when %s is spent, which has an outcome of its own', async (_, reply) => {
    server.reply(reply)

    const answer = await provider().prepare(request).send(signal)

    expect(answer).toMatchObject({ costUsd: 0, outcome: 'spent' })
    expect(answer.again).toBeUndefined()
  })

  test('stays nothing for an error that was there before the time was up', async () => {
    const late = new AbortController()
    const prepared = provider().prepare(request)
    server.reply(problem(529, 'overloaded_error'))
    // The time is up while the error is on its way from the SDK to us.
    const { text } = Response.prototype
    vi.spyOn(Response.prototype, 'text').mockImplementation(async function (this: Response) {
      const body = await text.call(this)
      late.abort()
      return body
    })

    expect(await prepared.send(late.signal)).toMatchObject({ costUsd: 0, outcome: 'busy' })
    expect(late.signal.aborted).toBe(true)
  })

  test('is nothing when Anthropic could not be reached, which can be tried again', async () => {
    await server.close()

    expect(await provider().prepare(request).send(signal)).toMatchObject({ again: {}, costUsd: 0, outcome: 'failed' })
  })

  const failing = (cause: object) => {
    const error = (details: object) => Object.assign(new Error((details as { code?: string }).code ?? 'failed'), details)
    const errors = (cause as { errors?: object[] }).errors?.map(error)
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: error({ ...cause, ...(errors && { errors }) }) }))
    return provider().prepare(request)
  }

  // As Node's fetch throws them.
  test.each([
    ['not made in time', { code: 'UND_ERR_CONNECT_TIMEOUT', name: 'ConnectTimeoutError' }],
    ['refused', { code: 'ECONNREFUSED', syscall: 'connect' }],
    ['not possible without a route', { code: 'EHOSTUNREACH', syscall: 'connect' }],
    ['not possible without an address', { code: 'ENOTFOUND', syscall: 'getaddrinfo' }],
    ['not possible to any address', { code: 'ETIMEDOUT', errors: [{ code: 'ETIMEDOUT', syscall: 'connect' }, { code: 'ENETUNREACH', syscall: 'connect' }] }],
  ])('is nothing when the connection was %s, which can be tried again', async (_, cause) => {
    expect(await failing(cause).send(signal)).toMatchObject({ again: {}, costUsd: 0, detail: cause.code, outcome: 'failed' })
  })

  test.each([
    ['lost its route', { code: 'EHOSTUNREACH', syscall: 'read' }, 'failed'],
    ['was reset', { code: 'ECONNRESET', syscall: 'read' }, 'failed'],
    ['went silent', { code: 'ETIMEDOUT', syscall: 'read' }, 'timeout'],
    ['brought no answer in the time Node gives it', { code: 'UND_ERR_HEADERS_TIMEOUT', name: 'HeadersTimeoutError' }, 'timeout'],
    ['failed at one address, after being open at another', { errors: [{ syscall: 'connect' }, { syscall: 'read' }] }, 'failed'],
  ] as const)('is the most when an open connection %s', async (_, cause, outcome) => {
    const prepared = failing(cause)

    const answer = await prepared.send(signal)

    expect(answer).toMatchObject({ costUsd: prepared.maxCostUsd, outcome })
    expect(answer.again).toBeUndefined()
  })

  test.each([
    ['the connection broke before the answer', 'hang up', 'failed'],
    ['the connection broke in the answer', beginning('hang up'), 'failed'],
    ['an error came in the answer', problemInside('api_error'), 'failed'],
    ['Anthropic was too busy in the middle of the answer', problemInside('overloaded_error'), 'busy'],
    ['the time was up in the middle of the answer', beginning('silence'), 'timeout'],
  ] as const)('is the most when %s, and it is not asked again', async (_, reply, outcome) => {
    server.reply(reply)
    const prepared = provider().prepare(request)

    const answer = await prepared.send(AbortSignal.timeout(500))

    expect(answer).toMatchObject({ costUsd: prepared.maxCostUsd, outcome, text: '' })
    expect(answer.again).toBeUndefined()
    expect(server.requests).toHaveLength(1)
  })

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
      problem(401, 'authentication_error', { text: `invalid x-api-key: ${key}` }),
      problem(400, 'invalid_request_error', { code: key, text: 'messages: Mein geheimer Text.' }),
      problem(429, 'rate_limit_error', { text: key }),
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
