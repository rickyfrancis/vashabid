/** A piece of a sentence: the wrong part a mistake or learner error marks, or the text around it. */
export interface SentencePart {
  marked: boolean
  text: string
}

/**
 * Wörter marks the wrong part of a sentence in `[brackets]` (*Das ist ganz
 * [schon] teuer.*): the parts, brackets dropped. An unclosed bracket stays
 * as written.
 */
export function markedSentence(sentence: string): SentencePart[] {
  const parts: SentencePart[] = []
  let rest = sentence
  for (let match = /\[([^\]]*)\]/.exec(rest); match; match = /\[([^\]]*)\]/.exec(rest)) {
    if (match.index > 0) parts.push({ marked: false, text: rest.slice(0, match.index) })
    parts.push({ marked: true, text: match[1] })
    rest = rest.slice(match.index + match[0].length)
  }
  if (rest !== '' || parts.length === 0) parts.push({ marked: false, text: rest })
  return parts
}
