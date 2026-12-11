import type { VocabularyEntry, WordReviewState } from './types'

/**
 * A learner's vocabulary by learning stage (the progress view, #40): words
 * learning, words learnt in review (every card solidly remembered) and known
 * words (learnt without review). Retired words (#41) count at no stage; how
 * many there are is said apart.
 */
export interface VocabularyByStage {
  known: number
  learning: number
  learnt: number
  retired: number
}

export function vocabularyByStage(
  entries: Iterable<VocabularyEntry>,
  stabilityOf: (entry: VocabularyEntry) => WordReviewState | undefined,
  stageOf: (entry: VocabularyEntry, review: WordReviewState | undefined) => 'learning' | 'learnt',
): VocabularyByStage {
  const counts: VocabularyByStage = { known: 0, learning: 0, learnt: 0, retired: 0 }
  for (const entry of entries) {
    if (entry.retired) counts.retired += 1
    else if (entry.known) counts.known += 1
    else counts[stageOf(entry, stabilityOf(entry))] += 1
  }
  return counts
}
