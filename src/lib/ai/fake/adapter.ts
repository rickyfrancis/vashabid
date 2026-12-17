import { z } from 'zod'

import { checked, noTokens, usd, type AiProvider, type PreparedRequest, type ProviderAnswer, type ProviderRequest } from '../provider'

const OUTPUT_TOKENS = 1_000

/** US dollars for a million tokens, made up like the rest, so that the limits can be tried too. */
const PRICE = 10

/**
 * Stands in for a provider in tests and while developing: no key, no network, made-up answers. The settings refuse it
 * in production (`parseAiSettings`).
 */
export class FakeProvider implements AiProvider {
  readonly name = 'fake'
  /** The last request, for tests. */
  last?: ProviderRequest
  /** What happens to the next requests. Without a text it makes one up. `busy` and `failed` can be asked again at once. */
  next: { again?: ProviderAnswer['again']; outcome: ProviderAnswer['outcome']; text?: string } = { outcome: 'answered' }

  prepare(request: ProviderRequest): PreparedRequest {
    checked(request)
    const parts = request.messages.flatMap(({ parts }) => parts)
    const input = request.instructions.length + parts.reduce((sum, part) => sum + (typeof part === 'string' ? part.length : 1_000), 0)
    const cost = (tokens: number) => usd(tokens * PRICE)
    const maxCostUsd = cost(input + OUTPUT_TOKENS)

    return {
      maxCostUsd,
      model: 'fake',
      send: async (signal) => {
        if (signal.aborted) return { costUsd: 0, outcome: 'timeout', text: '', tokens: noTokens }
        this.last = request
        const { next } = this
        const { outcome, text } = next
        if (outcome === 'timeout') {
          await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
          return { costUsd: maxCostUsd, outcome, text: '', tokens: noTokens }
        }
        if (outcome !== 'answered' && outcome !== 'refused' && outcome !== 'cut-off') {
          const again = 'again' in next ? next.again : outcome === 'busy' || outcome === 'failed' ? { afterMs: 0 } : undefined
          return { again, costUsd: 0, outcome, text: '', tokens: noTokens }
        }

        const answer = text ?? (request.schema ? JSON.stringify(sample(z.toJSONSchema(request.schema))) : 'An answer of the fake provider.')
        const output = Math.min(answer.length, OUTPUT_TOKENS)
        return { costUsd: cost(input + output), outcome, text: outcome === 'answered' ? answer : '', tokens: { ...noTokens, input, output } }
      },
    }
  }
}

type Schema = z.core.JSONSchema.JSONSchema

/** A value of the form the schema describes: the first choice and the smallest size of everything. */
function sample(schema: Schema): unknown {
  if (schema.const !== undefined) return schema.const
  if (schema.enum) return schema.enum[0]
  const choice = (schema.anyOf ?? schema.oneOf)?.[0]
  if (choice) return sample(choice as Schema)

  // Zod writes a union of plain types as a list.
  switch ([schema.type].flat()[0]) {
    case 'array':
      return Array.from({ length: schema.minItems ?? 1 }, () => sample(schema.items as Schema))
    case 'boolean':
      return true
    case 'integer':
    case 'number':
      return Math.max(schema.minimum ?? -Infinity, Math.min(1, schema.maximum ?? 1))
    case 'object':
      return Object.fromEntries((schema.required ?? []).map((name) => [name, sample(schema.properties![name] as Schema)]))
    case 'string':
      return 'fake'.padEnd(schema.minLength ?? 0, '.').slice(0, schema.maxLength)
    default:
      return null
  }
}
