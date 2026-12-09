import type { GrammarBrowseCardViewModel } from '@/features/grammar/types'
import type { CefrLevel } from '@/lib/payload/fields'
import type { WordType } from '@/features/words/constants'
import type { ScenarioBrowseCardViewModel } from '@/features/scenarios/types'
import type { WordBrowseCardViewModel } from '@/features/words/types'

export const SEARCH_PAGE_SIZE = 12

export type SearchParams = Record<string, string | string[] | undefined>

export interface SearchToken {
  cefrLevel?: CefrLevel
  /** The token's search keys (`searchKeysFor`), for a word's search index. */
  keys: string[]
  topicIDs: number[]
  /** The token's German spellings, for grammar topics and scenarios. */
  variants: string[]
  wordType?: WordType
}

/** What word search looks for: the whole query, and each of its tokens. */
export interface WordSearchQuery {
  /** The whole query's search keys: a headword, a form or a term as typed. */
  phraseKeys: string[]
  /**
   * A separable verb written apart with words between (*fängt morgen an*):
   * the finite verb with a trailing particle, as one form, and the prefix
   * the particle must be.
   */
  separable: SeparableCandidate[]
  tokens: SearchToken[]
}

export interface SeparableCandidate {
  formKeys: string[]
  prefixKey: string
}

export interface NormalizedSearchQuery {
  displayQuery: string
  phraseKeys: string[]
  separable: SeparableCandidate[]
  tokens: Omit<SearchToken, 'topicIDs'>[]
}

export interface SearchPaginationViewModel {
  hasNextPage: boolean
  hasPrevPage: boolean
  page: number
  totalDocs: number
  totalPages: number
}

export interface SearchPageViewModel {
  /**
   * Secondary results. Words stay the paginated primary list, so grammar is
   * capped and only present on the first page.
   */
  grammar: GrammarBrowseCardViewModel[]
  pagination: SearchPaginationViewModel
  /**
   * Secondary results, capped and first-page only like grammar.
   */
  scenarios: ScenarioBrowseCardViewModel[]
  query: string
  state: 'idle' | 'results'
  words: WordBrowseCardViewModel[]
}

export type SearchCanonicalQuery = Partial<Record<'page' | 'q', string>>

export type SearchResult =
  | { kind: 'page'; page: SearchPageViewModel }
  | { kind: 'redirect'; query: SearchCanonicalQuery }

export interface NormalizedSearchParams {
  isCanonical: boolean
  page: number
  query: string
}
