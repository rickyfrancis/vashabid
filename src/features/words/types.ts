import type { Word } from '@payload-types'
import type { CefrLevel } from '@/lib/payload/fields'
import type { SituationType } from '@/features/scenarios/constants'
import type { WordType, WordUsageLabel } from './constants'
import type { DetailedWordType } from './detailed-types'
import type { WordDetailMeaningsViewModel } from './meanings-view-model'
import type { WordDetailRelationsViewModel } from './relations-view-model'
import type { WordDetailFormsViewModel } from './forms-view-model'
import type { WordDetailExamplesViewModel } from './examples-view-model'
import type { WordDetailVerbViewModel } from './verb-view-model'
import type { WordDetailPronunciationViewModel } from './pronunciation-view-model'
import type { CoverageViewModel } from '@/features/batches/types'
import type { UsedInViewModel } from './commonness'

export interface LearnerSupportViewModel {
  bangla: string | null
  english: string
}

/**
 * A word's support line. English is null only for a word without English
 * terms: some imported Wörter words have none (das Okay) and are still shown.
 */
export interface WordSupportViewModel {
  bangla: string | null
  english: string | null
}

export interface HomeWordViewModel {
  cefrLevel: Word['cefrLevel']
  headword: string
  slug: string
  support: WordSupportViewModel
  wordType: Word['wordType']
}

export type WordBrowseSearchParams = Record<
  string,
  string | string[] | undefined
>

export interface WordBrowseFilters {
  level?: CefrLevel
  page: number
  topic?: string
  type?: WordType
}

export interface WordBrowseRepositoryFilters {
  cefrLevel?: CefrLevel
  page: number
  topicId?: number
  wordType?: WordType
}

export interface WordBrowseTopicViewModel {
  name: string
  slug: string
}

/** Rank and batch, the measured figures of an imported word. */
export interface WordFrequencyViewModel {
  batch: number
  rank: number
}

export interface WordBrowseCardViewModel {
  article: 'das' | 'der' | 'die' | null
  cefrEstimated: boolean
  cefrLevel: CefrLevel
  /** Null for a word written in Vashabid. */
  frequency: WordFrequencyViewModel | null
  headword: string
  slug: string
  support: WordSupportViewModel
  topics: WordBrowseTopicViewModel[]
  wordType: WordType
}

export interface WordDetailLanguageViewModel {
  commonMistakes: string[]
  explanation: string | null
  meanings: string[]
}

export interface WordDetailBanglaViewModel
  extends WordDetailLanguageViewModel {
  pronunciationHints: string[]
}

/**
 * Reverse link into the grammar feature: the published patterns that name this
 * word as an example.
 */
export interface WordDetailGrammarViewModel {
  cefrLevel: CefrLevel
  name: string
  slug: string
}

/**
 * Reverse link into the scenarios feature: the published conversations that
 * teach this word as key vocabulary.
 */
export interface WordDetailScenarioViewModel {
  cefrLevel: CefrLevel
  situationType: SituationType
  slug: string
  title: string
}

export interface WordDetailRelatedWordViewModel {
  article: 'das' | 'der' | 'die' | null
  cefrLevel: CefrLevel
  headword: string
  slug: string
  support: WordSupportViewModel
  wordType: WordType
}

/**
 * With the forms sections (noun, adjective, preposition) of `forms-view-model`,
 * the meanings of `meanings-view-model` and the examples and news sentences of
 * `examples-view-model`.
 */
export interface WordDetailPageViewModel
  extends WordDetailFormsViewModel,
    WordDetailMeaningsViewModel,
    WordDetailRelationsViewModel,
    WordDetailExamplesViewModel,
    WordDetailPronunciationViewModel {
  /** The verb section (#21) of `verb-view-model`; null for other words. */
  verb: null | WordDetailVerbViewModel
  article: 'das' | 'der' | 'die' | null
  cefrEstimated: boolean
  cefrLevel: CefrLevel
  /** Coverage up to the word (percent); null without Wörter figures. */
  coverage: CoverageViewModel | null
  /** Everything the word is, or its exact type (#236); empty where the word type says it all. */
  detailedWordTypes: DetailedWordType[]
  /** Null for a word written in Vashabid. */
  frequency: WordFrequencyViewModel | null
  grammar: WordDetailGrammarViewModel[]
  headword: string
  lemma: string
  /**
   * Where the word is notably more frequent, film and TV subtitles against
   * the news; null when neither, or unmeasured. A measured figure.
   */
  moreCommonIn: 'spoken' | 'written' | null
  /** How common it is in speech and in writing, in words (#272); null when unmeasured. */
  usedIn: null | UsedInViewModel
  relatedWords: WordDetailRelatedWordViewModel[]
  scenarios: WordDetailScenarioViewModel[]
  slug: string
  support: {
    bangla: WordDetailBanglaViewModel | null
    english: WordDetailLanguageViewModel
  }
  topics: WordBrowseTopicViewModel[]
  usageLabels: WordUsageLabel[]
  wordType: WordType
}

export interface WordBrowsePaginationViewModel {
  hasNextPage: boolean
  hasPrevPage: boolean
  page: number
  totalDocs: number
  totalPages: number
}

export interface WordBrowsePageViewModel {
  filters: WordBrowseFilters
  options: {
    levels: readonly CefrLevel[]
    topics: WordBrowseTopicViewModel[]
    wordTypes: readonly WordType[]
  }
  pagination: WordBrowsePaginationViewModel
  words: WordBrowseCardViewModel[]
}

export type WordBrowseCanonicalQuery = Partial<
  Record<'level' | 'page' | 'topic' | 'type', string>
>

export type WordBrowseResult =
  | { kind: 'page'; page: WordBrowsePageViewModel }
  | { kind: 'redirect'; query: WordBrowseCanonicalQuery }
