import type { FormLookup, LinkCandidate } from './form-lookup'

/** One word of a sentence: its span (`sentence.slice(start, end)`) and the list word it links to. */
export interface LinkedToken<Ref> {
  end: number
  start: number
  /** None for a word the list lacks (a name, a rare word). */
  word: LinkCandidate<Ref> | null
}

/** A word: letters, with inner hyphens or apostrophes (*E-Mail*, *geht's*). Numbers are no words. */
const WORD = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu

/** The more frequent word (lower rank) wins an ambiguous form. */
function mostFrequent<Ref>(candidates: readonly LinkCandidate<Ref>[]): LinkCandidate<Ref> | null {
  let best: LinkCandidate<Ref> | null = null
  for (const candidate of candidates) if (!best || candidate.rank < best.rank) best = candidate
  return best
}

/** What starts a sentence (or a quoted one) before a word: *„Ich?“ – Essen!* */
const SENTENCE_START = /[.!?:;„“”"«»‹›()–—‒]/u

interface Word {
  end: number
  /** First word of the sentence: its capital may be the lower-case word's. */
  sentenceStart: boolean
  start: number
  text: string
}

function wordsOf(sentence: string): Word[] {
  let previousEnd = 0
  return [...sentence.matchAll(WORD)].map((match) => {
    const word = {
      end: match.index + match[0].length,
      sentenceStart: previousEnd === 0 || SENTENCE_START.test(sentence.slice(previousEnd, match.index)),
      start: match.index,
      text: match[0],
    }
    previousEnd = word.end
    return word
  })
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/** The polite address: the pronoun *sie* and the determiner *ihr*, written with a capital. */
const POLITE_ADDRESS = /^(?:Sie|Ihnen|Ihr|Ihre|Ihrem|Ihren|Ihrer|Ihres)$/u

/**
 * A word's candidates: as written; at the start of a sentence also the
 * lower-case word's. Inside a sentence a capital is as written (a noun),
 * unless the list lacks it (*das Richtige* → richtig) or it is the polite
 * address (*Sie*, *Ihnen*: the pronoun, not the noun *das Sie*).
 */
function candidatesOf<Ref>(word: Word, lookup: FormLookup<Ref>): readonly LinkCandidate<Ref>[] {
  const elided = /^(.+)['’][\p{L}]+$/u.exec(word.text)
  if (elided && lookup.wordsWithForm(word.text).length === 0) {
    // *geht’s*: the word before the apostrophe.
    return candidatesOf({ ...word, text: elided[1] }, lookup)
  }
  const asWritten = lookup.wordsWithForm(word.text)
  const loweredText = lowerFirst(word.text)
  if (loweredText === word.text) return asWritten
  const lowered = lookup.wordsWithForm(loweredText)
  if (word.sentenceStart) return [...asWritten, ...lowered]
  if (asWritten.length === 0) return lowered
  if (POLITE_ADDRESS.test(word.text) && lowered.length > 0) return lowered
  return asWritten
}

/** What ends a clause between two words. */
const CLAUSE_END = /[.,!?:;„“”"«»‹›()–—‒]/u

/**
 * Conjunctions that start a new clause without a comma: a finite verb's
 * particle is never looked for past one (*er geht und fängt an*: *an* is
 * *anfangen*'s). A comma ends the search too. *Aber* and *denn* join
 * clauses after a comma; without one they are particles inside the clause
 * (*Wer ruft denn an?*, *Das sieht aber gut aus.*): stopping at them
 * changed 27 of the snapshot's 132,577 sentences, every one for the worse.
 */
const CLAUSE_BOUNDARY = new Set(['und', 'oder', 'sondern'])

/** Whether a clause ends right after word `index`: the sentence ends, punctuation or *und* follows. */
function endsClause(sentence: string, words: readonly Word[], index: number): boolean {
  const next = words[index + 1]
  if (!next) return true
  return CLAUSE_END.test(sentence.slice(words[index].end, next.start)) || CLAUSE_BOUNDARY.has(next.text)
}

/** Whether punctuation stands between two words, so they are in different clauses. */
function crossesClause(sentence: string, words: readonly Word[], index: number): boolean {
  return CLAUSE_END.test(sentence.slice(words[index - 1].end, words[index].start))
}

/**
 * The separable verb a finite verb forms with the particle at the end of its
 * clause (*fängt … an*), if any. A particle that is an adjective is left to
 * the adjective (*es geht mir gut*, not *gutgehen*).
 */
function splitVerb<Ref>(
  sentence: string,
  words: readonly Word[],
  index: number,
  lookup: FormLookup<Ref>,
): { particle: number; verb: LinkCandidate<Ref> } | null {
  for (let particle = index + 1; particle < words.length; particle++) {
    if (crossesClause(sentence, words, particle) || CLAUSE_BOUNDARY.has(words[particle].text)) return null
    if (!endsClause(sentence, words, particle)) continue
    const particleText = words[particle].text
    if (lookup.wordsWithForm(particleText).some((candidate) => candidate.wordType === 'adjective')) return null
    const finite = words[index]
    const finiteForms = finite.sentenceStart ? [finite.text, lowerFirst(finite.text)] : [finite.text]
    const verb = mostFrequent(finiteForms.flatMap((form) => lookup.verbsWithSplitForm(form, particleText)))
    return verb ? { particle, verb } : null
  }
  return null
}

/**
 * The token linker: a sentence in, its words out, each linked to its list
 * word through the form lookup. Ambiguous forms go to the more frequent
 * word; a separable verb's particle is linked with its verb as one word;
 * names, numbers and punctuation are not linked.
 */
export function linkSentence<Ref>(sentence: string, lookup: FormLookup<Ref>): LinkedToken<Ref>[] {
  const words = wordsOf(sentence)
  const tokens: LinkedToken<Ref>[] = words.map((word) => ({
    end: word.end,
    start: word.start,
    word: mostFrequent(candidatesOf(word, lookup)),
  }))
  for (const index of words.keys()) {
    const split = splitVerb(sentence, words, index, lookup)
    if (!split) continue
    tokens[index].word = split.verb
    tokens[split.particle].word = split.verb
  }
  return tokens
}
