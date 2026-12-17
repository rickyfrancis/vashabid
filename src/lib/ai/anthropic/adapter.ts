import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'

import { kindOf } from '@/lib/error-kind'
import { noTokens, usd, type AiProvider, type PreparedRequest, type ProviderAnswer, type ProviderRequest, type Tokens } from '../provider'
import type { Purpose } from '../types'
import { plans, prices } from './models'

/** The most one picture costs, in tokens: larger ones are made smaller by the API. */
const IMAGE_TOKENS = 4_784

/** For what the API adds to a request of its own, such as its words around a schema. */
const EXTRA_TOKENS = 1_000

/** Where a connection fails before anything was sent. */
const NEVER_SENT = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH/

interface Options {
  apiKey: string
  /** Another address than Anthropic's, for tests. */
  baseURL?: string
  models: Partial<Record<Purpose, string>>
}

/**
 * Anthropic's Messages API. The only file that may import the SDK (the lint rule and `lint.test.ts`).
 *
 * It asks for no `fallbacks`: a refused request is not answered by another model (ADR 0008).
 */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic'
  private readonly client: Anthropic

  constructor(private readonly options: Options) {
    this.client = new Anthropic({
      apiKey: options.apiKey,
      // Not from the environment, and neither are the next two: consent is for Anthropic, and only a log level of
      // `off` and no traces make sure that nothing a learner wrote gets into either.
      baseURL: options.baseURL ?? 'https://api.anthropic.com',
      logLevel: 'off',
      openTelemetry: false,
    })
  }

  prepare(request: ProviderRequest): PreparedRequest {
    const plan = plans[request.purpose]
    const model = this.options.models[request.purpose] ?? plan.model
    const price = prices.get(model)
    if (!price) throw new Error(`No price for the model of ${request.purpose}`)

    const format = request.schema && zodOutputFormat(request.schema)
    const body: Anthropic.MessageCreateParamsNonStreaming = {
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
        try {
          // The deadline is the signal's and ends all tries together. The SDK's own limit would count for each try, and
          // after it the request is sent again, although the API may charge for the first one too.
          return answer(await this.client.messages.create(body, { signal }), cost)
        } catch (error) {
          return failure(error, signal, maxCostUsd)
        }
      },
    }
  }
}

function block(part: ProviderRequest['messages'][number]['parts'][number]): Anthropic.ContentBlockParam {
  if (typeof part === 'string') return { text: part, type: 'text' }
  return { source: { data: Buffer.from(part.image).toString('base64'), media_type: part.type, type: 'base64' }, type: 'image' }
}

/** More tokens than the request can have: no token is shorter than a byte. */
function mostTokens(request: ProviderRequest, { output_config, system }: Anthropic.MessageCreateParamsNonStreaming): number {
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

function failure(error: unknown, signal: AbortSignal, maxCostUsd: number): ProviderAnswer {
  const result = (outcome: ProviderAnswer['outcome'], costUsd: number, detail?: string) => ({ costUsd, detail, outcome, text: '', tokens: noTokens })

  if (signal.aborted || error instanceof Anthropic.APIConnectionTimeoutError) return result('timeout', maxCostUsd)
  if (error instanceof Anthropic.APIError && error.status !== undefined) {
    const detail = code(error.status, error.type, error.requestID)
    if (error.status === 429 || error.status === 529) return result('busy', 0, detail)
    if (error.status === 401 || error.status === 403) return result('wrong-key', 0, detail)
    return result('failed', 0, detail)
  }
  // The SDK puts the error of the connection, which has the code, one level down.
  const kind = kindOf(error instanceof Anthropic.APIConnectionError ? error.cause : error)
  return result('failed', NEVER_SENT.test(kind) ? 0 : maxCostUsd, kind)
}
