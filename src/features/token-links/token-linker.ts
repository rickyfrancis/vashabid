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

/** A number with its own punctuation: a time (*10.30*, *10:30*), a decimal (*3,5*), an ordinal (*3.*). */
const NUMBER = /\d+(?:[.,:]\d+)*\.?/gu

/**
 * What stands between two words, a number's own punctuation left out: *um
 * 10.30 Uhr* and *am 3. Mai* go on in one clause. A comma after a number
 * still ends one (*um 10, dann*).
 */
function between(sentence: string, from: number, to: number): string {
  return sentence.slice(from, to).replace(NUMBER, '')
}

function wordsOf(sentence: string): Word[] {
  let previousEnd = 0
  return [...sentence.matchAll(WORD)].map((match) => {
    const word = {
      end: match.index + match[0].length,
      sentenceStart: previousEnd === 0 || SENTENCE_START.test(between(sentence, previousEnd, match.index)),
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
 * Conjunctions that can start a new clause without a comma. They join
 * phrases inside one clause too (*Er fängt mit Sport und Musik an.*), so one
 * ends a clause only when a new clause follows: a verb before the next
 * punctuation (*er geht und fängt an*: *an* is *anfangen*'s, not *angehen*'s).
 * A comma ends the search anyway. *Aber* and *denn* join clauses after a
 * comma; without one they are particles inside the clause (*Wer ruft denn
 * an?*, *Das sieht aber gut aus.*): stopping at them changed 27 of the
 * snapshot's 132,577 sentences, every one for the worse.
 */
const COORDINATING = new Set(['und', 'oder', 'sondern'])

/** A word that can only be a verb: all its candidates are verbs (not *sein*, also the determiner). */
function onlyVerb<Ref>(word: Word, lookup: FormLookup<Ref>): boolean {
  const candidates = candidatesOf(word, lookup)
  return candidates.length > 0 && candidates.every((candidate) => candidate.wordType === 'verb')
}

/** The forms a finite verb is looked up by: at a sentence start also in lower case. */
function finiteForms(word: Word): string[] {
  return word.sentenceStart ? [word.text, lowerFirst(word.text)] : [word.text]
}

/**
 * For each word, whether it is a coordinating conjunction that starts a new
 * clause: before the next punctuation a verb follows it, one that can only
 * be a verb or one that forms a separable verb with a later word there
 * (*und hört dann auf*).
 */
function clauseBoundaries<Ref>(sentence: string, words: readonly Word[], lookup: FormLookup<Ref>): boolean[] {
  return words.map((word, index) => {
    if (!COORDINATING.has(word.text)) return false
    let end = index + 1
    while (end < words.length && !crossesClause(sentence, words, end)) end++
    for (let next = index + 1; next < end; next++) {
      if (onlyVerb(words[next], lookup)) return true
      for (let particle = next + 1; particle < end; particle++) {
        const forms = finiteForms(words[next])
        if (forms.some((form) => lookup.verbsWithSplitForm(form, words[particle].text).length > 0)) return true
      }
    }
    return false
  })
}

/** Whether a clause ends right after word `index`: the sentence ends, punctuation or a new clause's conjunction follows. */
function endsClause(sentence: string, words: readonly Word[], boundaries: readonly boolean[], index: number): boolean {
  const next = words[index + 1]
  if (!next) return true
  return CLAUSE_END.test(between(sentence, words[index].end, next.start)) || boundaries[index + 1]
}

/** Whether punctuation stands between two words, so they are in different clauses. */
function crossesClause(sentence: string, words: readonly Word[], index: number): boolean {
  return CLAUSE_END.test(between(sentence, words[index - 1].end, words[index].start))
}

/**
 * The separable verb a finite verb forms with the particle at the end of its
 * clause (*fängt … an*), if any. A particle that is an adjective is left to
 * the adjective (*es geht mir gut*, not *gutgehen*).
 */
function splitVerb<Ref>(
  sentence: string,
  words: readonly Word[],
  boundaries: readonly boolean[],
  index: number,
  lookup: FormLookup<Ref>,
): { particle: number; verb: LinkCandidate<Ref> } | null {
  for (let particle = index + 1; particle < words.length; particle++) {
    if (crossesClause(sentence, words, particle) || boundaries[particle]) return null
    const endOfClause = endsClause(sentence, words, boundaries, particle)
    // Before *und*, *oder* or *sondern* joining two phrases the clause may end
    // (*Sie sah mich an und ich sie.*) or go on (*mit Sport und Musik an*):
    // the word is tried as the particle, and the search goes on past it.
    const beforeConjunction = !endOfClause && joinsPhrases(sentence, words, particle)
    if (!endOfClause && !beforeConjunction) continue
    const particleText = words[particle].text
    if (lookup.wordsWithForm(particleText).some((candidate) => candidate.wordType === 'adjective')) {
      if (endOfClause) return null
      continue
    }
    const verb = mostFrequent(finiteForms(words[index]).flatMap((form) => lookup.verbsWithSplitForm(form, particleText)))
    if (verb) return { particle, verb }
    if (endOfClause) return null
  }
  return null
}

/** Whether a coordinating conjunction follows word `index` directly, with no punctuation between. */
function joinsPhrases(sentence: string, words: readonly Word[], index: number): boolean {
  const next = words[index + 1]
  return Boolean(next) && COORDINATING.has(next.text) && !crossesClause(sentence, words, index + 1)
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
  const boundaries = clauseBoundaries(sentence, words, lookup)
  const splits = [...words.keys()].flatMap((index) => {
    const split = splitVerb(sentence, words, boundaries, index, lookup)
    return split ? [{ ...split, index }] : []
  })
  // Several words may form a separable verb with one particle (*lange … an*,
  // *mal … an*): a word that reads as a verb on its own, or has no reading of
  // its own (*Strengt … an*: only the separable verb has it), takes it first, then
  // one not at the sentence start (its capital lowered on a guess), then the
  // leftmost. A particle, or finite verb, once taken stays taken.
  const readsAsVerb = (index: number) => !tokens[index].word || tokens[index].word.wordType === 'verb'
  splits.sort(
    (a, b) =>
      Number(readsAsVerb(b.index)) - Number(readsAsVerb(a.index)) ||
      Number(words[a.index].sentenceStart) - Number(words[b.index].sentenceStart) ||
      a.index - b.index,
  )
  const taken = new Set<number>()
  for (const split of splits) {
    if (taken.has(split.index) || taken.has(split.particle)) continue
    tokens[split.index].word = split.verb
    tokens[split.particle].word = split.verb
    taken.add(split.index).add(split.particle)
  }
  return tokens
}
