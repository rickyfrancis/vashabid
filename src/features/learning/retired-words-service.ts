import { z } from 'zod'

import type { RetiredWords } from './retired-words'
import type { LearnerId } from './types'

/** A retired word as the review's notice shows it. */
export interface RetiredWordView {
  headword: string
  /** The word it can move to; null when no successor can be told. */
  successor: { headword: string; slug: string } | null
  wordId: number | string
}

export type RetiredWordResult = {
  status: 'already-done' | 'error' | 'moved' | 'no-successor' | 'removed'
}

const inputSchema = z.object({ wordId: z.number().int().positive() })

/**
 * The retired-words notice's service (#41). The learner comes from the
 * session, never the request; the successor is told again on every move.
 */
export class RetiredWordsService {
  constructor(
    private readonly retired: RetiredWords,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(learner: { id: LearnerId }): Promise<RetiredWordView[]> {
    return (await this.retired.list(learner.id)).map(({ successor, word }) => ({
      headword: word.headword,
      successor: successor ? { headword: successor.headword, slug: successor.slug } : null,
      wordId: word.id,
    }))
  }

  async remove(learner: { id: LearnerId }, input: unknown): Promise<RetiredWordResult> {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }

    const outcome = await this.retired.remove(learner.id, parsed.data.wordId)
    return { status: outcome === 'removed' ? 'removed' : 'already-done' }
  }

  async move(learner: { id: LearnerId }, input: unknown): Promise<RetiredWordResult> {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }

    const outcome = await this.retired.move(learner.id, parsed.data.wordId, this.now())
    if (outcome.status === 'not-retired') return { status: 'already-done' }
    return { status: outcome.status }
  }
}
