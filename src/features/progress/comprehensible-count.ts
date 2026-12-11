import { judgeSentence, type SentenceToken } from '@/features/learning/comprehensible'

/** An example or reading sentence, as its token links (#24) give it. */
export interface JudgedSentence {
  kind: 'example' | 'reading'
  tokens: readonly SentenceToken[]
}

/** How many example and reading sentences a learner can now read (comprehensible input, #38). */
export interface ComprehensibleCounts {
  examples: number
  reading: number
}

/**
 * Counts the sentences that are comprehensible for the words a learner
 * knows, judged as #38 judges a reading sentence (`judgeSentence` with no
 * word fixed): every word known, or one list word new. A sentence without
 * token links cannot be judged and is not counted.
 */
export function countComprehensibleSentences(
  sentences: Iterable<JudgedSentence>,
  known: ReadonlySet<number>,
): ComprehensibleCounts {
  const counts: ComprehensibleCounts = { examples: 0, reading: 0 }
  for (const sentence of sentences) {
    if (sentence.tokens.length === 0) continue
    if (!judgeSentence(sentence.tokens, known, null).comprehensible) continue
    if (sentence.kind === 'example') counts.examples += 1
    else counts.reading += 1
  }
  return counts
}
