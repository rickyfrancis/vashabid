/** A token of a sentence as #24's token links store it: its span and the list word it links to, or none. */
export interface SentenceToken {
  end: number
  start: number
  word?: null | number
}

/** How a sentence reads for a learner (comprehensible input, #38). */
export interface SentenceJudgement<Token extends SentenceToken = SentenceToken> {
  /** A comprehensible sentence: every word but the one being learnt is known. */
  comprehensible: boolean
  /** The tokens of the word being learnt (the new word), highlighted. */
  newWordTokens: Token[]
  /** The tokens of words the learner doesn't know, marked. */
  unknownTokens: Token[]
  /** How many distinct words are unknown (the new word not counted); sentences sort by it. */
  unknownWords: number
}

/**
 * Judges a sentence against the words a learner knows (`known`: their
 * vocabulary, or a visitor's batches), pure. A token linked to a known word
 * is known; any other word token is unknown, one that links to no list word
 * (a rare word or a name: #24 tells no names apart) too. Numbers and
 * punctuation are no tokens.
 *
 * - On a word page, `learntWord` is the page's word: its tokens are the new
 *   word, and the sentence is comprehensible when every other word is known.
 * - With no word fixed (`null`, a reading sentence), the sentence is
 *   comprehensible when at most one distinct word is unknown and that word is
 *   a list word: it is then the new word.
 */
export function judgeSentence<Token extends SentenceToken>(
  tokens: readonly Token[],
  known: ReadonlySet<number>,
  learntWord: null | number,
): SentenceJudgement<Token> {
  if (learntWord === null) {
    const unknown = tokens.filter((token) => !isKnown(token, known))
    const onlyWord = unknown.length > 0 && distinctWords(unknown) === 1 && isLinked(unknown[0])
    if (onlyWord) return judgeSentence(tokens, known, unknown[0].word as number)
  }
  const newWordTokens = tokens.filter((token) => isLinked(token) && token.word === learntWord)
  const unknownTokens = tokens.filter((token) => !isKnown(token, known) && !newWordTokens.includes(token))
  return {
    comprehensible: unknownTokens.length === 0,
    newWordTokens,
    unknownTokens,
    unknownWords: distinctWords(unknownTokens),
  }
}

const isLinked = (token: SentenceToken): token is SentenceToken & { word: number } => typeof token.word === 'number'

const isKnown = (token: SentenceToken, known: ReadonlySet<number>) => isLinked(token) && known.has(token.word)

/** A linked word counts once however often it occurs; each unlinked token is a word of its own. */
function distinctWords(tokens: readonly SentenceToken[]): number {
  const linked = new Set<number>()
  let unlinked = 0
  for (const token of tokens) {
    if (isLinked(token)) linked.add(token.word)
    else unlinked++
  }
  return linked.size + unlinked
}

/** A sentence to sort: its judgement (null when it cannot be judged: no token links) and whether it was read. */
export interface SortableSentence {
  judgement: null | Pick<SentenceJudgement, 'comprehensible' | 'unknownWords'>
  read?: boolean
}

/**
 * Comprehensible input's order (#38): comprehensible sentences first, then
 * the rest; within each group unread before read, then by unknown words, and
 * ties keep the given (Wörter's) order. A sentence that cannot be judged
 * keeps its place, the others sorted around it.
 */
export function sortSentences<Sentence extends SortableSentence>(sentences: readonly Sentence[]): Sentence[] {
  const judged = sentences
    .map((sentence, index) => ({ index, sentence }))
    .filter((entry) => entry.sentence.judgement !== null)
  const sorted = [...judged].sort((a, b) => {
    const x = a.sentence.judgement!
    const y = b.sentence.judgement!
    return (
      Number(y.comprehensible) - Number(x.comprehensible) ||
      Number(Boolean(a.sentence.read)) - Number(Boolean(b.sentence.read)) ||
      x.unknownWords - y.unknownWords ||
      a.index - b.index
    )
  })
  const result = [...sentences]
  judged.forEach((slot, position) => {
    result[slot.index] = sorted[position].sentence
  })
  return result
}
