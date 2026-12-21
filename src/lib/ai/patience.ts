import type { Purpose } from './types'

/**
 * How long an answer may take, with every repetition, in milliseconds. A structured one that is asked for once more has it
 * again. Here and not in the service, so that commands without a database use the same numbers.
 */
export const PATIENCE: Record<Purpose, number> = { conversation: 45_000, explanation: 60_000, grading: 330_000, handwriting: 330_000 }

/** What a command gives a request that makes a long text: as for grading, and more for a longer one (15 minutes for 32,000 tokens). */
export const patienceForTokens = (maxTokens: number): number => Math.max(PATIENCE.grading, Math.ceil((maxTokens / 32_000) * 900_000))
