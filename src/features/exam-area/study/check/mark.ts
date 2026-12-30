import type { Grade } from '../../writing/grade'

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

/**
 * The corrections in the order of the text, numbered, each at its passage. Two that overlap can't both be marked: the
 * more important one is, and the other stands in the list only, after the marked ones. `corrections` come by importance.
 */
export function numbered(text: string, corrections: readonly Correction[]): NumberedCorrection[] {
  const searched = comparable(text)
  const taken: { end: number; start: number }[] = []
  const placed = corrections.map((correction) => {
    const at = placesOf(correction.quote, searched).find(({ end, start }) => taken.every((other) => end <= other.start || start >= other.end)) ?? null
    if (at) taken.push(at)
    return { ...correction, at }
  })
  return placed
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

/** What takes the place of a marked passage: a sign at its end that the text goes on with is not written twice. */
export function betterAt(text: string, { at, better }: NumberedCorrection): string {
  const next = at ? text[at.end] : undefined
  return next && /[.,!?;:]/.test(next) && better.endsWith(next) ? better.slice(0, -1) : better
}
