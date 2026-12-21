import type { z } from 'zod'

import { checkSchema } from './schema'
import { AiRequestError, type AiImage, type Purpose } from './types'

/** What an adapter is asked: `instructions` are Vashabid's, everything in `messages` is data. */
export interface ProviderRequest {
  instructions: string
  messages: ProviderMessage[]
  /**
   * For an offline command only (`src/lib/ai/offline.ts`): what the purpose's plan is changed to, such as more room for a
   * long text. The model needs a known price. Features of the site never set it; the fake provider ignores it.
   */
  plan?: PlanChange
  purpose: Purpose
  /** Asks for JSON of this form. The caller checks the answer against it. */
  schema?: z.ZodType
}

export interface PlanChange {
  effort?: 'high' | 'low' | 'medium'
  maxTokens?: number
  model?: string
}

export interface ProviderMessage {
  from: 'ai' | 'learner'
  parts: (AiImage | string)[]
}

export interface Tokens {
  cacheRead: number
  cacheWrite: number
  /** Without those of the cache. */
  input: number
  /** With the thinking before the answer. */
  output: number
}

export const providerOutcomes = ['answered', 'refused', 'cut-off', 'timeout', 'busy', 'wrong-key', 'spent', 'failed'] as const

export interface ProviderAnswer {
  /**
   * There when the provider did nothing and charged nothing, so that the same request may be sent again: after
   * `afterMs`, if the provider said when. The adapter itself sends a request once.
   */
  again?: { afterMs?: number }
  /** What the request cost, at most; when nobody can tell, the highest possible cost. */
  costUsd: number
  /** What the log may say about a failure: the provider's codes, never its words, which could repeat the request. */
  detail?: string
  outcome: (typeof providerOutcomes)[number]
  /** Empty unless `answered`. */
  text: string
  tokens: Tokens
}

/** A request that is ready to go. */
export interface PreparedRequest {
  /** The highest possible cost, for the limits. */
  maxCostUsd: number
  model: string
  /**
   * Sends it, once. Whatever goes wrong is an outcome: it never throws, and no error of the provider's leaves the adapter, as
   * it could hold the key or what a learner wrote. An abort is a `timeout`, which costs nothing if nothing
   * was sent yet. An error that the provider answered with stays what it is, also when the abort comes after it.
   */
  send(signal: AbortSignal): Promise<ProviderAnswer>
}

/**
 * A provider of AI: one adapter behind this interface, which picks the model for a purpose and knows its prices. The
 * contract tests (`test-support/contract.ts`) say what every adapter must do.
 */
export interface AiProvider {
  /** Its name in the settings, the usage and the consent. */
  name: string
  /** Throws an `AiRequestError` for a request that no provider takes (`checked`). */
  prepare(request: ProviderRequest): PreparedRequest
}

export const noTokens: Tokens = { cacheRead: 0, cacheWrite: 0, input: 0, output: 0 }

/** US dollars from millionths of one, rounded up to whole millionths. */
export const usd = (millionths: number) => Math.ceil(Number(millionths.toFixed(3))) / 1_000_000

/** Refuses what providers refuse, before anything is sent. Every adapter's `prepare` begins with it. */
export function checked({ instructions, messages, schema }: ProviderRequest): void {
  if (schema) checkSchema(schema)
  if (messages.length === 0 || messages.some(({ parts }) => parts.length === 0)) throw new AiRequestError('There is no data in the request.')
  for (const text of [instructions, ...messages.flatMap(({ parts }) => parts)]) {
    if (typeof text === 'string' && text.trim() === '') throw new AiRequestError('There is an empty text in the request.')
  }
  if (messages[0].from !== 'learner') throw new AiRequestError('A conversation must begin with the learner.')
  if (messages.at(-1)!.from !== 'learner') throw new AiRequestError('A conversation must end with the learner.')
}
