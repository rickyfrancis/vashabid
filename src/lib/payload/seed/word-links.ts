import type { WordLinkingSeedSummary } from './types'

/**
 * The IDs of a seed's linked words that exist among the stored words, in the
 * seed's order; every other link is recorded as dropped.
 */
export function keptWordIDs(
  seed: string,
  wordSlugs: readonly string[],
  wordIDs: ReadonlyMap<string, number>,
  summary: WordLinkingSeedSummary,
): number[] {
  const kept: number[] = []
  for (const word of wordSlugs) {
    const id = wordIDs.get(word)
    if (id === undefined) summary.droppedWordLinks.push({ seed, word })
    else kept.push(id)
  }
  return kept
}
