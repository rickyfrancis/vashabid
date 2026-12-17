import type { z } from 'zod'

import type { AiImage, Purpose } from './types'

/** What an adapter is asked: `instructions` are Vashabid's, everything in `messages` is data. */
export interface ProviderRequest {
  instructions: string
  messages: ProviderMessage[]
  purpose: Purpose
  /** Asks for JSON of this form. The caller checks the answer against it. */
  schema?: z.ZodType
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

export const providerOutcomes = ['answered', 'refused', 'cut-off', 'timeout', 'busy', 'wrong-key', 'failed'] as const

export interface ProviderAnswer {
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
   * Sends it. Whatever goes wrong is an outcome: it never throws, and no error of the provider's leaves the adapter, as
   * it could hold the key or what a learner wrote. An abort is a `timeout`.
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
  prepare(request: ProviderRequest): PreparedRequest
}

export const noTokens: Tokens = { cacheRead: 0, cacheWrite: 0, input: 0, output: 0 }

/** US dollars from millionths of one, rounded up to whole millionths. */
export const usd = (millionths: number) => Math.ceil(Number(millionths.toFixed(3))) / 1_000_000
