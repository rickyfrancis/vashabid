import type { GrammarPathState } from '@/features/learning/grammar-path'

/**
 * The grammar topic to do next, of those in learning order: the one with the most of the learner's recent mistake cards
 * (#147), or else the first ready one, or else the first that is not done. Only topics that can be finished: one without
 * exercises is done only by marking it, so where nobody can mark it, it would be next for ever.
 */
export function nextTopic(
  topics: readonly { id: number; name: string; slug: string }[],
  path: Pick<GrammarPathState, 'isDone' | 'isReady' | 'progressOf'>,
  canBeMarked: boolean,
  /** Mistake cards of the last 14 days, by topic id. */
  mistakes: ReadonlyMap<number, number> = new Map(),
): { name: string; slug: string } | null {
  const open = topics.filter(({ id }) => {
    // The path only knows topics that are not retired.
    const progress = path.progressOf(id)
    return progress !== null && (canBeMarked || progress.exercises > 0) && !path.isDone(id)
  })
  const most = Math.max(0, ...open.map(({ id }) => mistakes.get(id) ?? 0))
  const next = (most > 0 ? open.find(({ id }) => mistakes.get(id) === most) : undefined) ?? open.find(({ id }) => path.isReady(id)) ?? open[0]
  return next ? { name: next.name, slug: next.slug } : null
}
