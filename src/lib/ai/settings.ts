import { prices } from './anthropic/models'
import { purposes, type Purpose } from './types'

/** A provider with what its adapter needs. */
export type ProviderSettings =
  | { apiKey: string; models: Partial<Record<Purpose, string>>; name: 'anthropic' }
  | { name: 'fake' }

export interface AiSettings {
  limits: {
    /** Requests an account may make on a day (UTC), whatever comes of them. */
    dailyRequests: number
    /** US dollars an account may cost on a day (UTC). */
    dailyUsd: number
    /** US dollars the whole installation may cost in a month (UTC). */
    monthlyUsd: number
  }
  /** Null: there is no AI here, and every request is answered with `not-available`. */
  provider: null | ProviderSettings
  /** What the log should say at start. */
  warning: null | string
}

type Env = Record<string, string | undefined>

/**
 * The AI settings in these environment variables. A value that can't be right is refused; no message repeats one, as
 * somebody may have put the key in the wrong place.
 */
export function parseAiSettings(env: Env = process.env): AiSettings {
  const limits = {
    dailyRequests: requests(env, 'AI_DAILY_REQUESTS', 200),
    dailyUsd: dollars(env, 'AI_DAILY_LIMIT_USD', 2),
    monthlyUsd: dollars(env, 'AI_MONTHLY_LIMIT_USD', 60),
  }
  const name = read(env, 'AI_PROVIDER')

  if (name === '') return { limits, provider: null, warning: null }
  if (name === 'fake') {
    if (env.NODE_ENV === 'production') throw invalid('AI_PROVIDER', 'anthropic, or nothing: the fake provider makes up its answers and never runs in production')
    return { limits, provider: { name }, warning: null }
  }
  if (name !== 'anthropic') throw invalid('AI_PROVIDER', 'anthropic, or nothing to run without AI')

  const models = anthropicModels(env)
  const apiKey = read(env, 'ANTHROPIC_API_KEY')
  if (apiKey === '') {
    return { limits, provider: null, warning: 'AI is not available: AI_PROVIDER is anthropic, but ANTHROPIC_API_KEY is not set.' }
  }
  // It goes into a header: with anything else in it, every request would fail with an error that repeats it.
  if (!/^[\x21-\x7e]+$/.test(apiKey)) throw invalid('ANTHROPIC_API_KEY', 'the key as Anthropic shows it, without spaces')
  return { limits, provider: { apiKey, models, name }, warning: null }
}

function anthropicModels(env: Env): Partial<Record<Purpose, string>> {
  const models: Partial<Record<Purpose, string>> = {}
  for (const purpose of purposes) {
    const name = `AI_MODEL_${purpose.toUpperCase()}`
    const model = read(env, name)
    if (model === '') continue
    if (!prices.has(model)) throw invalid(name, `a model whose price Vashabid knows: ${[...prices.keys()].join(', ')}`)
    models[purpose] = model
  }
  return models
}

function dollars(env: Env, name: string, standard: number): number {
  const value = read(env, name)
  if (value === '') return standard
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) throw invalid(name, 'an amount in US dollars, such as 2 or 0.50')
  return Number(value)
}

function requests(env: Env, name: string, standard: number): number {
  const value = read(env, name)
  if (value === '') return standard
  if (!/^\d{1,6}$/.test(value)) throw invalid(name, 'a whole number, such as 200')
  return Number(value)
}

const read = (env: Env, name: string) => env[name]?.trim() ?? ''

function invalid(name: string, expected: string) {
  return new Error(`${name} is not valid. Write ${expected}.`)
}
