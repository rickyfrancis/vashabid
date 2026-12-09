import type { LinkedToken } from './token-linker'

/** An example's i+1 scores (measured figures), as Wörter stores them. */
export interface IPlusOneScores {
  /** The highest batch of the sentence's other list words; 0 when it has none. */
  otherWordsMaxBatch: number
  /** How many of the sentence's words link to no list word (names included). */
  unknownWords: number
}

/**
 * The i+1 scores of a linked sentence for the word it shows (`ownWord`), or
 * of every word in it when it shows none (a grammar example).
 */
export function iPlusOneScores<Ref>(tokens: readonly LinkedToken<Ref>[], ownWord: null | Ref): IPlusOneScores {
  let otherWordsMaxBatch = 0
  let unknownWords = 0
  for (const token of tokens) {
    if (!token.word) unknownWords++
    else if (ownWord === null || token.word.ref !== ownWord) {
      otherWordsMaxBatch = Math.max(otherWordsMaxBatch, token.word.batch)
    }
  }
  return { otherWordsMaxBatch, unknownWords }
}
