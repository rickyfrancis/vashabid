import { spokenGerman } from './spoken-german'

/**
 * Words as they are said, to compare a transcript with what speech-to-text heard, or with what a learner wrote (#146).
 * Case, punctuation and digits don't count: both sides are read as German speakers say them first.
 */

export interface SaidWord {
  /** Lower case, without punctuation. */
  word: string
  /** A number, time, date, price or name: it must be there exactly. */
  isKey: boolean
  /** A name after Herr or Frau: speech-to-text can't know how it is spelled, only how it sounds. */
  isName?: boolean
}

const morphemes = 'null|eins|ein|zwei|drei|vier|fünf|sechs|sech|sieben|sieb|acht|neun|zehn|elf|zwölf|zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig|hundert|tausend|und|millionen|million'
const cardinal = new RegExp(`^(?:${morphemes})+$`)
const ordinal = new RegExp(`^(?:erst|dritt|siebt|acht|(?:${morphemes})+s?t)(?:e|en|er|es|em)$`)
/** Words that look like numbers and are none: articles, and "und" alone. */
const notNumbers = new Set(['ein', 'eine', 'einen', 'einem', 'einer', 'eines', 'und'])
const keyNouns = new Set([
  'uhr', 'euro', 'cent', 'prozent',
  'januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember',
  'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonnabend', 'sonntag',
])
/** A capitalised word after one of these is a name. */
const beforeNames = new Set(['herr', 'herrn', 'frau', 'familie', 'doktor'])

const isNumber = (word: string) => !notNumbers.has(word) && (cardinal.test(word) || ordinal.test(word))

const spelled = /(?<![\p{L}-])(?:\p{L}-){2,}\p{L}(?![\p{L}-])/gu

/** The words of a text as they are said, each with whether it must be there exactly. */
export function saidWords(text: string, { ordinals = true }: { ordinals?: boolean } = {}): SaidWord[] {
  const words: SaidWord[] = []
  let rest = 0
  const add = (part: string) => {
    for (const written of spokenGerman(part, { ordinals }).split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
      const word = written.toLowerCase()
      const previous = words.at(-1)?.word ?? ''
      const isName = beforeNames.has(previous) && /^\p{Lu}/u.test(written)
      words.push({ isKey: isName || isNumber(word) || keyNouns.has(word), ...(isName ? { isName } : {}), word })
    }
  }
  for (const match of text.matchAll(spelled)) {
    add(text.slice(rest, match.index))
    for (const letter of spokenGerman(match[0]).split(' ')) words.push({ isKey: true, word: letter.toLowerCase() })
    rest = match.index + match[0].length
  }
  add(text.slice(rest))
  return words
}

export const keyWordsOf = (text: string): string[] => saidWords(text).flatMap(({ isKey, word }) => (isKey ? [word] : []))

/** One step from the expected words to the others. */
export type Step = { expected: SaidWord; kind: 'same' } | { expected: SaidWord; kind: 'missing' } | { expected: SaidWord; given: string; kind: 'other' } | { given: string; kind: 'added' }

/** The fewest steps from one list of words to the other, in order. Of equal ones a changed word comes before an added one. */
export function alignWords(expected: readonly SaidWord[], given: readonly string[], same = (a: SaidWord, b: string) => a.word === b): Step[] {
  const costs = Array.from({ length: expected.length + 1 }, (_, row) => Array.from({ length: given.length + 1 }, (_, column) => (row === 0 ? column : column === 0 ? row : 0)))
  for (let row = 1; row <= expected.length; row++) {
    for (let column = 1; column <= given.length; column++) {
      const change = costs[row - 1][column - 1] + (same(expected[row - 1], given[column - 1]) ? 0 : 1)
      costs[row][column] = Math.min(change, costs[row][column - 1] + 1, costs[row - 1][column] + 1)
    }
  }
  const steps: Step[] = []
  let row = expected.length
  let column = given.length
  while (row > 0 || column > 0) {
    const isSame = row > 0 && column > 0 && same(expected[row - 1], given[column - 1])
    if (row > 0 && column > 0 && costs[row][column] === costs[row - 1][column - 1] + (isSame ? 0 : 1)) {
      steps.push(isSame ? { expected: expected[row - 1], kind: 'same' } : { expected: expected[row - 1], given: given[column - 1], kind: 'other' })
      row--
      column--
    } else if (column > 0 && costs[row][column] === costs[row][column - 1] + 1) {
      steps.push({ given: given[column - 1], kind: 'added' })
      column--
    } else {
      steps.push({ expected: expected[row - 1], kind: 'missing' })
      row--
    }
  }
  return steps.reverse()
}

export interface TranscriptionCheck {
  /** The share of the transcript's words that were not heard as they are: 0.04 is 4 %. */
  difference: number
  /** What differs: "+ added", "- missing", "said → heard". */
  differences: string[]
  /** Numbers, times, dates, prices and names that were not heard exactly. */
  missing: string[]
  passed: boolean
}

/** Compares a transcript with what speech-to-text heard in its recording. At most `limit` of the words may differ. */
export function checkTranscription(transcript: string, heard: string, limit: number): TranscriptionCheck {
  // Speech-to-text writes "die Sieben. Danach …" and "im zweiten Stock" alike, as "die 7. Danach" and "im 2. Stock": its
  // digit with a full stop before a capital is read both ways, and the reading closer to the transcript counts.
  const [asOrdinals, asNumbers] = [true, false].map((ordinals) => compared(transcript, saidWords(heard, { ordinals }), limit))
  return asNumbers.differences.length + asNumbers.missing.length < asOrdinals.differences.length + asOrdinals.missing.length ? asNumbers : asOrdinals
}

function compared(transcript: string, heard: readonly SaidWord[], limit: number): TranscriptionCheck {
  const expected = saidWords(transcript)
  const steps = alignWords(expected, heard.map(({ word }) => word), ({ isName, word }, given) => word === given || (isName === true && soundOf(word) === soundOf(given)))
  const differences = steps.flatMap((step) =>
    step.kind === 'same' ? [] : step.kind === 'added' ? [`+ ${step.given}`] : step.kind === 'missing' ? [`- ${step.expected.word}`] : [`${step.expected.word} → ${step.given}`],
  )
  const missing = steps.flatMap((step) => (step.kind !== 'added' && step.kind !== 'same' && step.expected.isKey ? [step.expected.word] : []))
  const difference = expected.length === 0 ? 0 : Math.round((differences.length / expected.length) * 1000) / 1000
  return { difference, differences, missing, passed: difference <= limit && missing.length === 0 }
}

/**
 * How a German speaker says a word, by the "Kölner Phonetik" (Hans Joachim Postel, 1969): Becker and Bäcker, Okoye and
 * Okoje sound the same. Only for names, whose spelling speech-to-text can't know.
 */
export function soundOf(word: string): string {
  const letters = word.toLowerCase().replace(/[äöü]/g, 'a').replace(/ß/g, 's').replace(/[^a-z]/g, '')
  let codes = ''
  for (let index = 0; index < letters.length; index++) {
    const [before, letter, after] = [letters[index - 1] ?? '', letters[index], letters[index + 1] ?? '']
    if ('aeijouy'.includes(letter)) codes += '0'
    else if (letter === 'b' || (letter === 'p' && after !== 'h')) codes += '1'
    else if ('dt'.includes(letter)) codes += 'csz'.includes(after) && after !== '' ? '8' : '2'
    else if ('fvw'.includes(letter) || letter === 'p') codes += '3'
    else if ('gkq'.includes(letter)) codes += '4'
    else if (letter === 'c') {
      const hard = index === 0 ? 'ahkloqrux'.includes(after) && after !== '' : !'sz'.includes(before) && 'ahkoqux'.includes(after) && after !== ''
      codes += hard ? '4' : '8'
    } else if (letter === 'x') codes += 'ckq'.includes(before) && before !== '' ? '8' : '48'
    else if (letter === 'l') codes += '5'
    else if ('mn'.includes(letter)) codes += '6'
    else if (letter === 'r') codes += '7'
    else if ('sz'.includes(letter)) codes += '8'
  }
  const collapsed = codes.replace(/(.)\1+/g, '$1')
  return collapsed.charAt(0) + collapsed.slice(1).replaceAll('0', '')
}
