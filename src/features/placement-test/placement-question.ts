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

/** A meaning as the set of its words: lower case, without brackets, punctuation and small words. */
function wordsOf(meaning: string): Set<string> {
  const bare = meaning.replace(/\([^)]*\)/g, ' ')
  const words = (bare.trim() ? bare : meaning)
    .toLowerCase()
    .split(/[^\p{L}\p{N}'’-]+/u)
    .filter(Boolean)
  const telling = words.filter((word) => !smallWords.has(word))
  return new Set(telling.length > 0 ? telling : words)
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
  const others = other.meanings.map(wordsOf)
  return one.meanings
    .map(wordsOf)
    .some((mine) => others.some((theirs) => contains(mine, theirs) || contains(theirs, mine)))
}

function shuffled<Item>(items: readonly Item[], random: () => number): Item[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[result[index], result[other]] = [result[other], result[index]]
  }
  return result
}

/**
 * The question for a word, with wrong options from the words given. Null when
 * fewer than three of them differ in meaning from the word and each other.
 */
export function placementQuestion(
  word: PlacementWord,
  others: readonly PlacementWord[],
  random: () => number,
): PlacementQuestion | null {
  const chosen = [word]
  for (const other of shuffled(others, random)) {
    if (chosen.some((taken) => sharesMeaning(taken, other))) continue
    chosen.push(other)
    if (chosen.length > WRONG_OPTIONS) break
  }
  if (chosen.length <= WRONG_OPTIONS) return null

  return {
    headword: word.headword,
    options: shuffled(chosen, random).map(({ meanings }) => meanings[0]),
    wordId: word.id,
  }
}
