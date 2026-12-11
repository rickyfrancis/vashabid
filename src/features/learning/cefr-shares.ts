import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'

import type { IndexWord } from './types'

/** Of one CEFR level's words, how many are in a learner's vocabulary (the progress view, #40). */
export interface CefrLevelShare {
  inVocabulary: number
  level: CefrLevel
  total: number
}

/**
 * Per CEFR level, in CEFR order, the level's words and how many of them
 * count as in the vocabulary. Levels Wörter estimated from the rank count as
 * the word's level; words without a level, and levels without words, are
 * left out.
 */
export function cefrLevelShares(
  words: Iterable<IndexWord>,
  inVocabulary: (word: IndexWord) => boolean,
): CefrLevelShare[] {
  const shares = new Map<CefrLevel, CefrLevelShare>()
  for (const word of words) {
    const level = word.cefrLevel
    if (!level) continue
    const share = shares.get(level) ?? { inVocabulary: 0, level, total: 0 }
    share.total += 1
    if (inVocabulary(word)) share.inVocabulary += 1
    shares.set(level, share)
  }
  return cefrLevels.flatMap((level) => {
    const share = shares.get(level)
    return share ? [share] : []
  })
}
