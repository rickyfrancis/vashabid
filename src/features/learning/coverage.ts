import type { IndexWord, LearningStage, VocabularyEntry } from './types'

/** Shares of film and TV German (spoken) and of the news (written), in %. */
export interface CoverageShares {
  spoken: number
  written: number
}

/**
 * A learner's coverage (spec #15): the sum of their vocabulary words' own
 * coverage shares, over every word they have seen (the whole vocabulary) and
 * over the learnt words only. Retired words are left out of both.
 */
export interface Coverage {
  learnt: CoverageShares
  seen: CoverageShares
}

export interface CoverageWord {
  entry: VocabularyEntry
  stage: LearningStage
  word: IndexWord | undefined
}

/**
 * Sums the words' shares. A word outside the content index (archived, or no
 * longer published) or without a measured share adds nothing.
 */
export function coverageOf(words: readonly CoverageWord[]): Coverage {
  const coverage: Coverage = { learnt: { spoken: 0, written: 0 }, seen: { spoken: 0, written: 0 } }
  for (const { entry, stage, word } of words) {
    if (entry.retired || !word) continue
    const spoken = Number(word.coverageShareSpoken ?? 0)
    const written = Number(word.coverageShareWritten ?? 0)
    coverage.seen.spoken += spoken
    coverage.seen.written += written
    if (stage === 'learnt') {
      coverage.learnt.spoken += spoken
      coverage.learnt.written += written
    }
  }
  return coverage
}
