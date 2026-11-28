import { createHash } from 'node:crypto'

/** What a meaning id is derived from: a Wörter sense as stored in `senses`. */
export interface MeaningIdSource {
  definition_de: null | string
  english: null | string
  gloss_en: null | string
  homograph: null | number
  qualifier: null | string
  source: string
  source_sense: null | string
}

/**
 * The stable key of a sense: neither Wörter's row id nor its position, which
 * change between Wörter versions. Within its word, a sense is named by the
 * dictionary it came from, its homograph and that dictionary's sense number
 * (Wiktionary's "[4]"), which survive a reorder and a rewrite of the
 * definition. A sense without a number (English Wiktionary's) is named by its
 * content instead: it keeps its id while its content stays.
 */
function senseKey(wordImportKey: string, sense: MeaningIdSource): string {
  const base = [wordImportKey, sense.source, sense.homograph ?? '']
  const name =
    sense.source_sense?.trim()
      ? ['sense', sense.source_sense.trim()]
      : [
          'content',
          sense.definition_de?.trim() ?? '',
          sense.english?.trim() ?? '',
          sense.gloss_en?.trim() ?? '',
          sense.qualifier?.trim() ?? '',
        ]
  return [...base, ...name].join('\u0000')
}

/**
 * The fixed meaning ids of one word's senses, in the order given (Wörter's).
 * An id is a hash of the sense's stable key, so it carries no provenance. Two
 * senses with one key (Wiktionary's "[1]" split into 1a and 1b without new
 * numbers) are told apart by their order among those senses.
 */
export function meaningIdsOf(
  wordImportKey: string,
  senses: readonly MeaningIdSource[],
): string[] {
  const seen = new Map<string, number>()
  return senses.map((sense) => {
    const key = senseKey(wordImportKey, sense)
    const occurrence = (seen.get(key) ?? 0) + 1
    seen.set(key, occurrence)
    const unique = occurrence === 1 ? key : `${key}\u0000${occurrence}`
    return createHash('sha256').update(unique).digest('hex').slice(0, 16)
  })
}
