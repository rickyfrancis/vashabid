import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'

import { kindOf } from '@/lib/error-kind'
import { checked, noTokens, usd, type AiProvider, type PreparedRequest, type ProviderAnswer, type ProviderRequest, type Tokens } from '../provider'
import type { Purpose } from '../types'
import { plans, prices } from './models'

/** The most one picture costs, in tokens: larger ones are made smaller by the API. */
const IMAGE_TOKENS = 4_784

/** For what the API adds to a request of its own, such as its words around a schema. */
const EXTRA_TOKENS = 1_000

/** The month of our tier or our contract is used up. */
const SPENT_CODES = new Set(['enforced_spend_limit_reached', 'contract_spend_limit_reached'])

/**
 * A limit that we set in the Console is reached. The API gives it no code, so its words are all there is to tell it by:
 * https://platform.claude.com/docs/en/api/rate-limits#setting-your-own-spend-limit
 */
const OUR_LIMIT = /^You have reached your specified (?:workspace )?API usage limits/

interface Options {
  apiKey: string
  /** Another address than Anthropic's, for tests. */
  baseURL?: string
  models: Partial<Record<Purpose, string>>
}

/**
 * Anthropic's Messages API. The only file that may import the SDK (the lint rule and `lint.test.ts`).
 *
 * It asks for no `fallbacks`: a refused request is not answered by another model (ADR 0009).
 */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic'
  private readonly client: Anthropic

  constructor(private readonly options: Options) {
    this.client = withoutCustomHeaders(
      () =>
        new Anthropic({
          apiKey: options.apiKey,
          // Not from the environment, and neither are the next two: consent is for Anthropic, and only a log level of
          // `off` and no traces make sure that nothing a learner wrote gets into either.
          baseURL: options.baseURL ?? 'https://api.anthropic.com',
          logLevel: 'off',
          fetch: connecting,
          // The service asks again, as it checks consent and limits before each request.
          maxRetries: 0,
          openTelemetry: false,
        }),
    )
  }

  prepare(request: ProviderRequest): PreparedRequest {
    checked(request)
    const plan = { ...plans[request.purpose], ...definedOnly(request.plan) }
    const model = request.plan?.model ?? this.options.models[request.purpose] ?? plan.model
    const price = prices.get(model)
    if (!price) throw new Error(`No price for the model of ${request.purpose}`)

    const format = request.schema && zodOutputFormat(request.schema)
    const body: Anthropic.MessageStreamParams = {
      max_tokens: plan.maxTokens,
      messages: request.messages.map(({ from, parts }) => ({ content: parts.map(block), role: from === 'ai' ? 'assistant' : 'user' })),
      model,
      output_config: { effort: plan.effort, ...(format && { format: { schema: format.schema, type: format.type } }) },
      // The fixed part, kept in the provider's cache for five minutes.
      system: [{ cache_control: { type: 'ephemeral' }, text: request.instructions, type: 'text' }],
    }

    const cost = (tokens: Tokens) =>
      usd(tokens.input * price.input + tokens.output * price.output + tokens.cacheRead * price.cacheRead + tokens.cacheWrite * price.cacheWrite)
    const maxCostUsd = cost({ cacheRead: 0, cacheWrite: mostTokens(request, body), input: 0, output: plan.maxTokens })

    return {
      maxCostUsd,
      model,
      send: async (signal) => {
        if (signal.aborted) return failed('timeout', 0)
        try {
          // As a stream, because a connection on which nothing happens for minutes may be cut on its way.
          return answer(await this.client.messages.stream(body, { signal }).finalMessage(), cost)
        } catch (error) {
          return failure(error, signal, maxCostUsd)
        }
      },
    }
  }
}

const definedOnly = <T extends object>(value?: T): Partial<T> => Object.fromEntries(Object.entries(value ?? {}).filter(([, item]) => item !== undefined)) as Partial<T>

function block(part: ProviderRequest['messages'][number]['parts'][number]): Anthropic.ContentBlockParam {
  if (typeof part === 'string') return { text: part, type: 'text' }
  return { source: { data: Buffer.from(part.image).toString('base64'), media_type: part.type, type: 'base64' }, type: 'image' }
}

/** More tokens than the request can have: no token is shorter than a byte. */
function mostTokens(request: ProviderRequest, { output_config, system }: Anthropic.MessageStreamParams): number {
  const parts = request.messages.flatMap(({ parts }) => parts)
  const text = JSON.stringify([system, output_config, parts.filter((part) => typeof part === 'string')])
  const images = parts.filter((part) => typeof part !== 'string').length
  return Buffer.byteLength(text) + images * IMAGE_TOKENS + EXTRA_TOKENS
}

/** Those of these that are codes: anything else might be a text. */
const code = (...parts: unknown[]) => parts.filter((part) => /^\w+$/.test(String(part ?? ''))).join(' ')

function answer({ content, stop_reason, usage }: Anthropic.Message, cost: (tokens: Tokens) => number): ProviderAnswer {
  const tokens = {
    cacheRead: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    input: usage.input_tokens,
    output: usage.output_tokens,
  }
  // Some refusals are free, but which ones can change.
  const result = (outcome: ProviderAnswer['outcome'], text = '') => ({ costUsd: cost(tokens), detail: code(stop_reason), outcome, text, tokens })

  if (stop_reason === 'refusal') return result('refused')
  if (stop_reason === 'max_tokens' || stop_reason === 'model_context_window_exceeded') return result('cut-off')
  const text = content.map((part) => (part.type === 'text' ? part.text : '')).join('')
  return stop_reason === 'end_turn' && text.trim() !== '' ? result('answered', text) : result('failed')
}

const failed = (outcome: ProviderAnswer['outcome'], costUsd: number, detail?: string, again?: ProviderAnswer['again']): ProviderAnswer => ({
  again,
  costUsd,
  detail,
  outcome,
  text: '',
  tokens: noTokens,
})

function failure(error: unknown, signal: AbortSignal, maxCostUsd: number): ProviderAnswer {
  // What Anthropic said stands, also when the time is up by now.
  if (error instanceof Anthropic.APIError && error.status !== undefined) return refusal(error, error.status)

  // The SDK puts the error of the connection, which has the code, one level down.
  const cause = (error as Error).cause ?? error
  if (cause instanceof NeverConnected) return failed('failed', 0, cause.code, {})
  // From here on Anthropic may have the request and charge for it, so it counts at its highest and is not sent again.
  // That includes two cases in which it never got there, as nothing tells them apart for certain: a TLS handshake that
  // fails, and a deadline that passes while connecting.
  if (signal.aborted || error instanceof Anthropic.APIConnectionTimeoutError) return failed('timeout', maxCostUsd)
  if (error instanceof Anthropic.APIError && error.type) {
    // It came in the middle of an answer.
    return failed(error.type === 'overloaded_error' ? 'busy' : 'failed', maxCostUsd, code(error.type, error.requestID))
  }
  return failed('failed', maxCostUsd, kindOf(cause))
}

/** The connection was never made, so Anthropic got nothing. Without the word that makes the SDK drop it (`connecting`). */
class NeverConnected extends Error {
  constructor(readonly code: string) {
    super('Never connected')
  }
}

/**
 * Node's fetch, which says when the connection was never made. The SDK can't: it makes one error of every time-out, that
 * of connecting and that of a request under way, and drops what caused it.
 */
const connecting: typeof fetch = async (input, init) => {
  try {
    return await fetch(input, init)
  } catch (error) {
    const { cause } = error as Error
    throw neverConnected(cause) ? new NeverConnected(kindOf(cause)) : error
  }
}

function neverConnected(cause: unknown): boolean {
  const { code, errors, syscall } = (cause ?? {}) as { code?: string; errors?: unknown[]; syscall?: string }
  // Node tries every address of a name and lists what went wrong with each.
  if (errors?.length) return errors.every(neverConnected)
  return code === 'UND_ERR_CONNECT_TIMEOUT' || syscall === 'connect' || syscall === 'getaddrinfo'
}

/** An error instead of an answer, which Anthropic doesn't charge for. */
function refusal({ apiMessage, errorCode, headers, requestID, type }: InstanceType<typeof Anthropic.APIError>, status: number): ProviderAnswer {
  const detail = code(status, type, errorCode, requestID)
  if (SPENT_CODES.has(errorCode ?? '') || OUR_LIMIT.test(apiMessage ?? '')) return failed('spent', 0, detail)
  if (status === 401 || status === 403) return failed('wrong-key', 0, detail)

  const busy = status === 429 || status === 529
  const seconds = headers?.get('retry-after')
  const again = (busy || status >= 500) && headers?.get('x-should-retry') !== 'false'
  return failed(busy ? 'busy' : 'failed', 0, detail, again ? (/^\d+$/.test(seconds ?? '') ? { afterMs: Number(seconds) * 1_000 } : {}) : undefined)
}

/** The SDK adds the headers in `ANTHROPIC_CUSTOM_HEADERS` to every request and has no option against it. */
function withoutCustomHeaders<T>(make: () => T): T {
  const { ANTHROPIC_CUSTOM_HEADERS: headers } = process.env
  delete process.env.ANTHROPIC_CUSTOM_HEADERS
  try {
    return make()
  } finally {
    if (headers !== undefined) process.env.ANTHROPIC_CUSTOM_HEADERS = headers
  }
}
