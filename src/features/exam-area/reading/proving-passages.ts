import type { ExamExplanation } from '@/features/exam/types'

/** Where a passage stands: in which text, from where to where. */
export interface PassageSpan {
  end: number
  start: number
  text: number
}

/** What stands between quotation marks, English or German ones. */
const QUOTED = /"([^"]+)"|[„“]([^„“”"]+)[“”"]/gu
const LETTER = /[\p{L}\p{M}\p{N}]/u

/** Every place where the text has exactly this, not as a part of a longer word. */
function placesOf(quote: string, body: string): number[] {
  const places: number[] = []
  for (let start = body.indexOf(quote); start !== -1; start = body.indexOf(quote, start + 1)) {
    if (!LETTER.test(body[start - 1] ?? '') && !LETTER.test(body[start + quote.length] ?? '')) places.push(start)
  }
  return places
}

/**
 * The passages that prove an answer. An exam task has no field for them: its explanations quote them. A quote is taken
 * where the texts have exactly that in one place, and nothing is guessed otherwise.
 */
export function provingPassages({ english, german }: ExamExplanation, texts: readonly string[]): PassageSpan[] {
  const quotes = new Set([english, german].flatMap((text) => [...text.matchAll(QUOTED)].map((match) => (match[1] ?? match[2]).trim())))
  return [...quotes].flatMap((quote) => {
    if (quote === '') return []
    const places = texts.flatMap((body, text) => placesOf(quote, body).map((start) => ({ end: start + quote.length, start, text })))
    return places.length === 1 ? places : []
  })
}
