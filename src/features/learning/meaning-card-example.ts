/** An example as the meaning card's example rule reads it. */
export interface CandidateExample {
  /** The reviewed Bangla translation (#43). */
  banglaTranslation?: string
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
 * own vocabulary. An example is *readable* when its other words are all from
 * batches the learner knows (`otherWordsMaxBatch` ≤ `knownUpToBatch`), and
 * *named* when its meaning has English, so the card's answer can say what it
 * shows (`hasEnglish`; an example without a meaning is not named). In order:
 *
 * 1. the main meaning's first readable example (in Wörter's order), when the
 *    main meaning has English;
 * 2. else the word's first readable named example;
 * 3. else the main meaning's first readable example, then the word's (the
 *    answer falls back to the word's English for a meaning without any);
 * 4. else the example whose other words reach the lowest batch: among the
 *    main meaning's examples when it has English and has examples, else among
 *    the word's named examples, else the main meaning's, else the word's.
 *
 * News sentences stay on the word page's "seen in the news"; an example
 * without a German sentence is left out. Null when nothing is left.
 */
export function meaningCardExample<Example extends CandidateExample>(
  examples: readonly Example[],
  meaningId: null | string,
  knownUpToBatch: number,
  hasEnglish: (meaningId: string) => boolean = () => true,
): Example | null {
  const usable = examples
    .filter((example) => example.kind !== 'news-sentence' && example.germanSentence.trim() !== '')
    .sort(inWorterOrder)
  const ofMeaning = usable.filter((example) => meaningId !== null && example.meaningId === meaningId)
  const named = usable.filter((example) => example.meaningId !== null && hasEnglish(example.meaningId))
  const mainNamed = meaningId !== null && hasEnglish(meaningId)
  const readable = (example: CandidateExample) => highestBatch(example) <= knownUpToBatch

  const chosen =
    (mainNamed ? ofMeaning.find(readable) : undefined) ??
    named.find(readable) ??
    ofMeaning.find(readable) ??
    usable.find(readable)
  if (chosen) return chosen

  const pools = [mainNamed ? ofMeaning : [], named, ofMeaning, usable]
  const fallback = pools.find((pool) => pool.length > 0) ?? []
  return fallback.reduce<Example | null>(
    (lowest, example) => (lowest === null || highestBatch(example) < highestBatch(lowest) ? example : lowest),
    null,
  )
}
