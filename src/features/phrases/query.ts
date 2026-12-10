import type { PhraseListFilters, PhraseListQuery } from './types'

/** The phrase list's canonical query: the word filter, and the page past the first. */
export function toPhraseListQuery(filters: PhraseListFilters): PhraseListQuery {
  return {
    ...(filters.word ? { word: filters.word } : {}),
    ...(filters.page > 1 ? { page: String(filters.page) } : {}),
  }
}
