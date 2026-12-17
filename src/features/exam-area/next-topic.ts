import type { GrammarPathState } from '@/features/learning/grammar-path'

/**
 * The grammar topic to do next, of those in learning order: the first ready one, or else the first that is not done.
 * Only topics that can be finished: one without exercises is done only by marking it, so where nobody can mark it, it
 * would be next for ever.
 */
export function nextTopic(
  topics: readonly { id: number; name: string; slug: string }[],
  path: Pick<GrammarPathState, 'isDone' | 'isReady' | 'progressOf'>,
  canBeMarked: boolean,
): { name: string; slug: string } | null {
  const open = topics.filter(({ id }) => {
    // The path only knows topics that are not retired.
    const progress = path.progressOf(id)
    return progress !== null && (canBeMarked || progress.exercises > 0) && !path.isDone(id)
  })
  const next = open.find(({ id }) => path.isReady(id)) ?? open[0]
  return next ? { name: next.name, slug: next.slug } : null
}
