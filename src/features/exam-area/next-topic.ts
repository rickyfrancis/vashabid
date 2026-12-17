import type { GrammarPathState } from '@/features/learning/grammar-path'

/** The grammar topic to do next, of those in learning order: the first ready one, or else the first that is not done. */
export function nextTopic(
  topics: readonly { id: number; name: string; slug: string }[],
  path: Pick<GrammarPathState, 'isDone' | 'isReady' | 'progressOf'>,
): { name: string; slug: string } | null {
  // The path only knows topics that are not retired.
  const open = topics.filter(({ id }) => path.progressOf(id) !== null && !path.isDone(id))
  const next = open.find(({ id }) => path.isReady(id)) ?? open[0]
  return next ? { name: next.name, slug: next.slug } : null
}
