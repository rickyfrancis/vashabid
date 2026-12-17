export interface TextPiece {
  /** Lesen Teil 5: the number of the gap that stands here; the piece has no text then. */
  gap?: number
  /** The numbers of the items this passage proves; only after checking. */
  proves?: number[]
  text: string
  /** A word Vashabid has. */
  word?: { headword: string; slug: string }
}

interface Span {
  end: number
  start: number
}

export interface TextMarks {
  passages?: readonly (Span & { item: number })[]
  words?: readonly (Span & { headword: string; slug: string })[]
}

const GAP = /\{\{(\d+)\}\}/g

/** A German text cut where something begins or ends: a word to tap, a gap, a proving passage. */
export function textPieces(body: string, { passages = [], words = [] }: TextMarks): TextPiece[] {
  const gaps = [...body.matchAll(GAP)].map((match) => ({ end: match.index + match[0].length, gap: Number(match[1]), start: match.index }))
  const cuts = [...new Set([0, body.length, ...[...gaps, ...passages, ...words].flatMap(({ end, start }) => [start, end])])].sort((a, b) => a - b)

  return cuts.slice(0, -1).map((start, index) => {
    const end = cuts[index + 1]
    const covers = (span: Span) => span.start <= start && span.end >= end
    const gap = gaps.find(covers)
    if (gap) return { gap: gap.gap, text: '' }
    const word = words.find(covers)
    const proves = passages.filter(covers).map(({ item }) => item)
    return {
      ...(proves.length > 0 ? { proves } : {}),
      text: body.slice(start, end),
      ...(word ? { word: { headword: word.headword, slug: word.slug } } : {}),
    }
  })
}
