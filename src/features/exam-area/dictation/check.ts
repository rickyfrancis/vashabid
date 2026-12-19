import { alignWords, saidWords, type SaidWord } from '@/lib/exam-audio/compare'
import { spokenGerman } from '@/lib/exam-audio/spoken-german'

/** Longer than any sentence of a task: what is longer is not looked at. */
export const MAX_GIVEN_LENGTH = 400

export type Hint = 'case' | 'ss'
export interface CheckedWord {
  /** What the learner wrote there, as written; null where nothing was. */
  given: null | string
  hints: Hint[]
  /** A number, time, date, price or name. */
  isKey: boolean
  /** `capital`: a noun written without its capital letter, which counts as a mistake. */
  mark: 'added' | 'capital' | 'hint' | 'missing' | 'right' | 'wrong'
  /** The word of the sentence as it is said, in lower case; null for a word that was added. */
  word: null | string
  /** The same as it is written, as it is said: `Uhr` for `uhr`. */
  written: null | string
}

export interface CheckedDictation {
  isRight: boolean
  words: CheckedWord[]
}

/**
 * As said, so that "9:30" and "neun Uhr dreißig" are the same words, but in the case they were written in. A learner's
 * `uhr` or `euro` is read as the unit too: its case is then only a hint.
 */
const writtenWords = (text: string, anyCase = false) => spokenGerman(text, { anyCase }).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const folded = (word: string) => word.toLowerCase().replaceAll('ß', 'ss')

/**
 * Between two words, a quote that opens: after a space or a line break. One right after a word closes, or is an
 * apostrophe. Before the first word, any quote opens.
 */
const OPENING_QUOTE = /\s[„"“‚'«»]/u

/**
 * For each written word: whether it may begin with a small letter where the sentence has a capital (#166), which is the
 * first word, and each after a full stop, `!`, `?`, `:`, a line break or an opening quote; and which word it is part of,
 * as the parts of a hyphenated word ("E-Mail") are one word.
 */
function wordsOf(text: string): { free: boolean; word: number }[] {
  const words: { free: boolean; word: number }[] = []
  let isStart = true
  let joined = false
  let word = -1
  for (const part of spokenGerman(text).split(/([^\p{L}\p{N}]+)/u)) {
    if (/[\p{L}\p{N}]/u.test(part)) {
      if (!joined) word += 1
      words.push({ free: isStart, word })
      isStart = false
      joined = false
    } else {
      if (/[.!?:\n]/u.test(part) || OPENING_QUOTE.test(part) || (words.length === 0 && /[„"“‚'«»]/u.test(part))) isStart = true
      joined = /^[-‐‑]$/u.test(part)
    }
  }
  return words
}
const startsWithCapital = (word: string) => /^\p{Lu}/u.test(word)

/**
 * A dictation sentence against what the learner wrote (#146), word by word. Numbers count in digits or words alike, as
 * both are read as they are said. A name has to be spelled exactly; any other word may differ in case and in ß or ss,
 * which the learner is shown as a hint. A noun (#166), any word written with a capital letter that `wordsOf` does not
 * free, is a mistake without its capital, once for a hyphenated word. The sentence is right when no word is wrong,
 * missing or added.
 */
export function checkDictation(sentenceAsStored: string, givenAsSent: string): CheckedDictation {
  // `ü` may come as one code point or as `u` and a mark: the same letter.
  const sentence = sentenceAsStored.normalize('NFC')
  const given = givenAsSent.normalize('NFC')
  const said = saidWords(sentence)
  const cased = writtenWords(sentence)
  const parts = wordsOf(sentence)
  const isWritten = cased.length === said.length && parts.length === said.length
  const expected = said.map((word, index) => ({
    ...word,
    isNoun: isWritten && !parts[index].free && startsWithCapital(cased[index]),
    whole: isWritten ? parts[index].word : index,
    written: isWritten ? cased[index] : word.word,
  }))
  const written = given.length > MAX_GIVEN_LENGTH ? [] : writtenWords(given, true)
  const same = (word: SaidWord & { written?: string }, other: string) =>
    word.isName ? word.word === other.toLowerCase() : folded(word.word) === folded(other)

  // The steps keep the order of both lists: each word that is in the sentence, and each that was written, comes in turn.
  let at = 0
  let wrote = 0
  /** The hyphenated words already marked: a word without its capital letters is one mistake. */
  const withoutCapital = new Set<number>()
  const words = alignWords(expected, written, same).map((step): CheckedWord => {
    if (step.kind === 'added') return { given: written[wrote++], hints: [], isKey: false, mark: 'added', word: null, written: null }
    const { isKey, isNoun, whole, word, written: original } = expected[at++]
    const writtenHere = step.kind === 'missing' ? null : written[wrote++]
    const base = { isKey, word, written: original }
    if (step.kind === 'missing') return { ...base, given: null, hints: [], mark: 'missing' }
    if (step.kind === 'other') return { ...base, given: writtenHere, hints: [], mark: 'wrong' }
    const hints = hintsOf(original, writtenHere ?? '')
    if (isNoun && !startsWithCapital(writtenHere ?? '') && !withoutCapital.has(whole)) {
      withoutCapital.add(whole)
      return { ...base, given: writtenHere, hints: hints.filter((hint) => hint !== 'case'), mark: 'capital' }
    }
    return { ...base, given: writtenHere, hints, mark: hints.length > 0 ? 'hint' : 'right' }
  })
  return { isRight: written.length > 0 && words.every(({ mark }) => mark === 'right' || mark === 'hint'), words }
}

function hintsOf(expected: string, given: string): Hint[] {
  const hints: Hint[] = []
  if (expected.replaceAll('ß', 'ss') !== given.replaceAll('ß', 'ss')) hints.push('case')
  if (expected.toLowerCase() !== given.toLowerCase()) hints.push('ss')
  return hints
}
