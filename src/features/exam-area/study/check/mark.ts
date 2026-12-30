import { importances, type Grade } from '../../writing/grade'

type Correction = Grade['corrections'][number]

/** A correction with its number on the page, and where its passage stands in the text; null when it can't be shown there. */
export interface NumberedCorrection extends Correction {
  at: null | { end: number; start: number }
  number: number
}

/** The text cut at its marked passages. */
export type Piece = { correction: NumberedCorrection; text: string } | { correction: null; text: string }

const isInWord = (character = '') => /[\p{L}\p{M}\p{N}]/u.test(character)

/**
 * A text as quotes are compared (`isPassageOf`): one space for all white space, one kind of quotation mark. `from` is
 * where each character of it stands in the text, and one more for the end.
 */
function comparable(text: string): { from: number[]; plain: string } {
  let plain = ''
  const from: number[] = []
  for (const { 0: found, index } of text.matchAll(/[„“”"»«‟‚‘’'‹›`´]+|\s+|[^]/gu)) {
    const as = /^\s/.test(found) ? ' ' : /^[„“”"»«‟‚‘’'‹›`´]/.test(found) ? '"' : found
    for (let part = 0; part < as.length; part += 1) from.push(index + part)
    plain += as
  }
  return { from: [...from, text.length], plain }
}

/** The places of a passage in the text, whole words only. */
function placesOf(quote: string, { from, plain }: ReturnType<typeof comparable>) {
  const wanted = comparable(quote.normalize('NFC').trim()).plain
  const places: { end: number; start: number }[] = []
  if (wanted === '') return places
  for (let at = plain.indexOf(wanted); at >= 0; at = plain.indexOf(wanted, at + 1)) {
    const end = at + wanted.length
    const cuts = (isInWord(plain[at - 1]) && isInWord(plain[at])) || (isInWord(plain[end - 1]) && isInWord(plain[end]))
    if (!cuts) places.push({ end: from[end], start: from[at] })
  }
  return places
}

const SENTENCE_SIGN = /[.!?]/

/** With the sign that follows, where the better passage ends in one that takes its place: "helfen." and "helfen?". */
function withSign(text: string, better: string, { end, start }: { end: number; start: number }) {
  const next = text[end] ?? ''
  const last = better.at(-1) ?? ''
  const isReplaced = /[.,!?;:]/.test(next) && (next === last || (SENTENCE_SIGN.test(next) && SENTENCE_SIGN.test(last)))
  return { end: isReplaced ? end + 1 : end, start }
}

/**
 * The corrections in the order of the text, numbered, each at its passage. Two that overlap can't both be marked: the
 * more important one is, and the other stands in the list only, after the marked ones. `corrections` come in the order
 * of the letter, as the teacher wrote them: a passage that stands in it more than once is the next one after the
 * correction before.
 */
export function numbered(text: string, corrections: readonly Correction[]): NumberedCorrection[] {
  const searched = comparable(text)
  const places = corrections.map(({ better, quote }) => placesOf(quote, searched).map((place) => withSign(text, better, place)))
  const at: (null | { end: number; start: number })[] = corrections.map(() => null)
  const isFree = ({ end, start }: { end: number; start: number }) => at.every((other) => !other || end <= other.start || start >= other.end)

  const byImportance = corrections.map((_, index) => index).sort((a, b) => importances.indexOf(corrections[a].importance) - importances.indexOf(corrections[b].importance))
  for (const index of byImportance) if (places[index].length === 1 && isFree(places[index][0])) at[index] = places[index][0]
  for (const [index, found] of places.entries()) {
    if (found.length < 2) continue
    const before = at.slice(0, index).findLast((place) => place !== null)?.end ?? 0
    const free = found.filter(isFree)
    at[index] = free.find(({ start }) => start >= before) ?? free[0] ?? null
  }
  return corrections
    .map((correction, index) => ({ ...correction, at: at[index] }))
    .sort((a, b) => (a.at?.start ?? Infinity) - (b.at?.start ?? Infinity))
    .map((correction, index) => ({ ...correction, number: index + 1 }))
}

export function piecesOf(text: string, corrections: readonly NumberedCorrection[]): Piece[] {
  const pieces: Piece[] = []
  let done = 0
  for (const correction of corrections) {
    if (!correction.at) continue
    if (correction.at.start > done) pieces.push({ correction: null, text: text.slice(done, correction.at.start) })
    pieces.push({ correction, text: text.slice(correction.at.start, correction.at.end) })
    done = correction.at.end
  }
  if (done < text.length) pieces.push({ correction: null, text: text.slice(done) })
  return pieces
}
