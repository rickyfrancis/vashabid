import type { WordType } from '@/features/words/constants'

/** A word the placement test can ask, or take a wrong option from. */
export interface PlacementWord {
  batch: number
  headword: string
  id: number
  /** Every English meaning, the one shown as its option first; then those of words written alike (sein). */
  meanings: string[]
  rank: number
  wordType: WordType
}

/** What the learner sees. Nothing in it says which option is right. */
export interface PlacementQuestion {
  headword: string
  options: string[]
  wordId: number
}

const WRONG_OPTIONS = 3

/** Words that say nothing about a meaning when other words stand beside them. */
const smallWords = new Set([
  'a', 'an', 'be', 'of', 'oneself', 'sb', 'somebody', 'someone', 'something', 'sth', 'the', 'to',
])

/** A text as the set of its words: lower case, without punctuation and small words. */
function wordsOf(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}'’-]+/u)
    .filter(Boolean)
  const telling = words.filter((word) => !smallWords.has(word))
  return new Set(telling.length > 0 ? telling : words)
}

/**
 * What a meaning says, without its brackets: the whole of it, and each of the
 * alternatives it holds ("state/government", "content or satisfied"). The whole
 * still counts: "go down" is in "go up or down the stairs", but in neither half.
 */
function readingsOf(meaning: string): Set<string>[] {
  const bare = meaning.replace(/\([^)]*\)/g, ' ')
  const alternatives = (bare.trim() ? bare : meaning).split(/\/|\s+or\s+/i)
  return [alternatives.join(' '), ...alternatives].map(wordsOf)
}

const contains = (outer: Set<string>, inner: Set<string>) =>
  inner.size > 0 && [...inner].every((word) => outer.has(word))

/**
 * Whether two words have an English meaning in common, so that one's meaning
 * could pass as the other's. A meaning inside a longer one counts ("finish",
 * "finish work"): better a wrong option too few than a second right answer.
 */
export function sharesMeaning(
  one: Pick<PlacementWord, 'meanings'>,
  other: Pick<PlacementWord, 'meanings'>,
): boolean {
  const others = other.meanings.flatMap(readingsOf)
  return one.meanings
    .flatMap(readingsOf)
    .some((mine) => others.some((theirs) => contains(mine, theirs) || contains(theirs, mine)))
}

export function shuffled<Item>(items: readonly Item[], random: () => number): Item[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[result[index], result[other]] = [result[other], result[index]]
  }
  return result
}

/**
 * The words whose meanings are the options of a question about `word`: the word and `wrongOptions` of the words given
 * (three in the placement test) that differ in meaning from it and each other, in the order shown. Null when there are
 * too few of them.
 */
export function placementChoice(
  word: PlacementWord,
  others: readonly PlacementWord[],
  random: () => number,
  wrongOptions = WRONG_OPTIONS,
): PlacementWord[] | null {
  const chosen = [word]
  for (const other of shuffled(others, random)) {
    if (chosen.some((taken) => sharesMeaning(taken, other))) continue
    chosen.push(other)
    if (chosen.length > wrongOptions) break
  }
  if (chosen.length <= wrongOptions) return null
  return shuffled(chosen, random)
}

/** The question for a word, with wrong options from the words given; null where there are too few (`placementChoice`). */
export function placementQuestion(
  word: PlacementWord,
  others: readonly PlacementWord[],
  random: () => number,
  wrongOptions = WRONG_OPTIONS,
): PlacementQuestion | null {
  const chosen = placementChoice(word, others, random, wrongOptions)
  return chosen && { headword: word.headword, options: chosen.map(({ meanings }) => meanings[0]), wordId: word.id }
}
