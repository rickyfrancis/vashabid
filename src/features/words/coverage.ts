import type { Word } from '@payload-types'

import type { CoverageViewModel } from '@/features/batches/types'

/**
 * Coverage up to a word: the share of film and TV German and of the news the
 * words up to and including it cover (percent). Null without Wörter figures.
 */
export function wordCoverage(word: Word): CoverageViewModel | null {
  const spoken = word.measures?.coverageSpoken
  const written = word.measures?.coverageWritten
  return typeof spoken === 'number' && typeof written === 'number' ? { spoken, written } : null
}
