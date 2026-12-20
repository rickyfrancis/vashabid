import type { Purpose } from '../types'

/** US dollars for a million tokens, which is millionths of a dollar for one. */
interface Prices {
  cacheRead: number
  cacheWrite: number
  input: number
  output: number
}

/**
 * The models that can be used: those with a price here, as without one the cost of a request can't be limited.
 * From https://platform.claude.com/docs/en/about-claude/pricing (2026-12-17), cache writes for 5 minutes.
 */
export const prices: ReadonlyMap<string, Prices> = new Map([
  ['claude-opus-5-5', { cacheRead: 0.2, cacheWrite: 5, input: 4, output: 20 }],
  ['claude-sonnet-5-5', { cacheRead: 0.1, cacheWrite: 2.5, input: 2, output: 10 }],
])

interface Plan {
  effort: 'high' | 'low' | 'medium'
  /** The most an answer may have, with the thinking before it, which these models always do. */
  maxTokens: number
  model: string
}

/** Who answers what. `AI_MODEL_<PURPOSE>` sets another model. */
export const plans: Record<Purpose, Plan> = {
  // One or two short sentences, after a little thinking: a learner can't make the partner write a long text (#155, fix 1).
  conversation: { effort: 'low', maxTokens: 1_000, model: 'claude-sonnet-5-5' },
  explanation: { effort: 'medium', maxTokens: 8_000, model: 'claude-sonnet-5-5' },
  grading: { effort: 'medium', maxTokens: 12_000, model: 'claude-opus-5-5' },
  handwriting: { effort: 'medium', maxTokens: 6_000, model: 'claude-opus-5-5' },
}
