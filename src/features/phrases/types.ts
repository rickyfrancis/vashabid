import type { Phrase } from '@payload-types'

import type { WordUsageLabel } from '@/features/words/constants'

export type PhraseType = Phrase['type']

/** A phrase in a list: the phrase list and a word page's phrases. */
export interface PhraseCardViewModel {
  /** The reviewed Bangla meaning (#43). */
  banglaMeaning?: string
  /** The first English term, if any. */
  english: null | string
  phrase: string
  slug: string
  type: PhraseType
  usageLabels: WordUsageLabel[]
}

export interface PhraseListFilters {
  page: number
  /** A word's slug: only the phrases with that word. */
  word?: string
}

export type PhraseListSearchParams = Record<string, string | string[] | undefined>

export type PhraseListQuery = Partial<Record<'page' | 'word', string>>

export interface PhraseListPageViewModel {
  filters: PhraseListFilters
  pagination: {
    hasNextPage: boolean
    hasPrevPage: boolean
    page: number
    totalDocs: number
    totalPages: number
  }
  phrases: PhraseCardViewModel[]
  /** The word the list is filtered by. */
  word: null | { headword: string; slug: string }
}

export type PhraseListResult =
  | { kind: 'page'; page: PhraseListPageViewModel }
  | { kind: 'redirect'; query: PhraseListQuery }

/** A word the phrase contains, linked to its page. */
export interface PhraseWordViewModel {
  headword: string
  /** The word Wörter files the phrase under. */
  isHeadword: boolean
  slug: string
}

export interface PhraseDetailViewModel {
  banglaExplanation?: string
  banglaMeaning?: string
  english: string[]
  example: null | { banglaTranslation?: string; english: null | string; german: string }
  germanNote: null | string
  phrase: string
  slug: string
  type: PhraseType
  /** Every type, main type first. */
  types: PhraseType[]
  usageLabels: WordUsageLabel[]
  variants: string[]
  words: PhraseWordViewModel[]
}

/** A word page's phrases (#26): its main phrase, and the first phrases with the word. */
export interface WordPhrasesViewModel {
  /** The phrase the word is mostly learnt in, linked when a phrase with that text exists. */
  mainPhrase: null | { banglaMeaning?: string; english: null | string; phrase: string; slug: null | string }
  /** The most frequent phrases with the word, at most `WORD_PAGE_PHRASES`. */
  phrases: PhraseCardViewModel[]
  /** How many phrases have the word. */
  total: number
  /** The word's slug, for the link to the phrase list filtered by it. */
  wordSlug: string
}
