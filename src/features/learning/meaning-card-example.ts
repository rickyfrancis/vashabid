/** An example as the meaning card's example rule reads it. */
export interface CandidateExample {
  englishTranslation: null | string
  germanSentence: string
  kind: string
  meaningId: null | string
  /** Wörter's order. */
  order: null | number
  /** The i+1 score: the highest batch of the sentence's other words. */
  otherWordsMaxBatch: null | number
}

const inWorterOrder = (a: CandidateExample, b: CandidateExample) =>
  (a.order ?? Infinity) - (b.order ?? Infinity)

const highestBatch = (example: CandidateExample) => example.otherWordsMaxBatch ?? Infinity

/**
 * The example a meaning card shows (spec #15: "shown with a comprehensible
 * example"), until #38 judges comprehensible sentences against the learner's
 * own vocabulary. In order:
 *
 * 1. the meaning's first example (in Wörter's order) whose other words are
 *    all from batches the learner knows (`otherWordsMaxBatch` ≤
 *    `knownUpToBatch`);
 * 2. else the word's first such example, of any meaning;
 * 3. else the meaning's example whose other words reach the lowest batch (the
 *    word's, when the meaning has none).
 *
 * News sentences stay on the word page's "seen in the news"; an example
 * without a German sentence is left out. Null when nothing is left.
 */
export function meaningCardExample(
  examples: readonly CandidateExample[],
  meaningId: null | string,
  knownUpToBatch: number,
): CandidateExample | null {
  const usable = examples
    .filter((example) => example.kind !== 'news-sentence' && example.germanSentence.trim() !== '')
    .sort(inWorterOrder)
  const ofMeaning = usable.filter((example) => meaningId !== null && example.meaningId === meaningId)
  const known = (example: CandidateExample) => highestBatch(example) <= knownUpToBatch

  const comprehensible = ofMeaning.find(known) ?? usable.find(known)
  if (comprehensible) return comprehensible

  const fallback = ofMeaning.length > 0 ? ofMeaning : usable
  return fallback.reduce<CandidateExample | null>(
    (lowest, example) => (lowest === null || highestBatch(example) < highestBatch(lowest) ? example : lowest),
    null,
  )
}
