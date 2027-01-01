import {
  detailedWordTypeNames,
  detailedWordTypes,
  plainDetailedTypes,
  type DetailedWordType,
} from '@/features/words/detailed-types'
import type { WordType } from '@/features/words/constants'

/** A word's detailed German word types (#236), only where they say more than its main type. */
export interface PreparedDetailedWordTypes {
  /** In Wörter's order. */
  detailedWordTypes?: DetailedWordType[]
}

const typesByName = new Map(detailedWordTypes.map((type) => [detailedWordTypeNames[type], type]))

/** prepare: Wörter's German terms of a word (`words.pos_de`); an unknown one stops prepare. */
export function toDetailedWordTypes(terms: readonly string[], wordType: WordType, word: string): PreparedDetailedWordTypes {
  const types = [
    ...new Set(
      terms.map((term) => {
        const type = typesByName.get(term.trim())
        if (!type) throw new Error(`Unknown Wörter detailed word type "${term}" for ${word}`)
        return type
      }),
    ),
  ]
  const saysMore = types.some((type) => type !== plainDetailedTypes[wordType])
  return saysMore ? { detailedWordTypes: types } : {}
}

/** A word's detailed types as plain values for the fingerprint, left out when empty: one stored before #236 still matches. */
export function detailedWordTypesValues(source: Record<string, unknown>): Record<string, unknown> {
  const types = Array.isArray(source.detailedWordTypes) ? source.detailedWordTypes : []
  return types.length > 0 ? { detailedWordTypes: types } : {}
}
