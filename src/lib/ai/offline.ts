import type { z } from 'zod'

import { noTokens, type PreparedRequest, type ProviderAnswer, type Tokens } from './provider'
import type { AiFailure } from './types'

/**
 * Asking the provider from a command, with no account, no database and no site limits: what `pnpm exam:calibrate` and
 * the study letter commands share. A command builds its provider straight from the settings; the layer of ADR 0009
 * (consent, limits of the site) is for requests of learners and does not apply.
 */

/** As on the site: an answer that doesn't fit the form is asked for once more. */
const ANSWERS = 2
/** How often a request goes out that the provider did nothing with, and so charged nothing for. */
const SENDINGS = 3
/** Long enough for a long text with thinking before it. */
const PATIENCE = 600_000

export interface Spent {
  costUsd: number
  /** Without a limit: nothing stops the command. */
  maxUsd?: number
  /** The highest cost of every request that was sent, as it may cost that much until the bill says otherwise. */
  reservedUsd: number
  tokens: Tokens
}

export const newSpent = (maxUsd?: number): Spent => ({ costUsd: 0, maxUsd, reservedUsd: 0, tokens: noTokens })

/** The limit would be passed by the next request: nothing more is sent. */
export class OverBudget extends Error {
  override readonly name = 'OverBudget'
  constructor(readonly spent: Spent) {
    super(`Stopped before a request that could pass the limit of $${spent.maxUsd?.toFixed(2)} (reserved so far: $${spent.reservedUsd.toFixed(2)}).`)
  }
}

export const add = (a: Tokens, b: Tokens): Tokens => ({
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  input: a.input + b.input,
  output: a.output + b.output,
})

/** Sends a request, again where the provider did nothing with it. Throws when the key is wrong, or the limit is near. */
export async function send(prepared: PreparedRequest, spent: Spent): Promise<ProviderAnswer> {
  for (let sending = 1; ; sending += 1) {
    if (spent.maxUsd !== undefined && spent.reservedUsd + prepared.maxCostUsd > spent.maxUsd) throw new OverBudget(spent)
    spent.reservedUsd += prepared.maxCostUsd
    const answer = await prepared.send(AbortSignal.timeout(PATIENCE))
    spent.costUsd += answer.costUsd
    spent.tokens = add(spent.tokens, answer.tokens)
    if (answer.outcome === 'wrong-key' || answer.outcome === 'spent') throw new Error(`The AI provider answers nothing any more (${answer.outcome}).`)
    if (!answer.again || sending === SENDINGS) return answer
    await new Promise((resolve) => setTimeout(resolve, answer.again?.afterMs ?? 1_000 * 2 ** sending))
  }
}

export type Asked<T> = { kind: 'answered'; value: T } | { kind: Exclude<AiFailure | ProviderAnswer['outcome'], 'answered'> }

/** The answer in the form of the schema, or why there is none. `prepare` is called for each sending, as the same request. */
export async function askStructured<T>(prepare: () => PreparedRequest, schema: z.ZodType<T>, spent: Spent): Promise<Asked<T>> {
  for (let answer = 1; answer <= ANSWERS; answer += 1) {
    const { outcome, text } = await send(prepare(), spent)
    if (outcome !== 'answered') return { kind: outcome }
    const verdict = schema.safeParse(parsed(text))
    if (verdict.success) return { kind: 'answered', value: verdict.data }
  }
  return { kind: 'invalid-answer' }
}

function parsed(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return undefined
  }
}
