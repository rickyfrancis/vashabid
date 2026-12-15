import type { ExplanationCredit } from '@/features/credits/view-model'
import type { SituationType } from '@/features/scenarios/constants'
import type { GrammarExerciseSetViewModel } from './exercises/view-model'
import type { GrammarPathTopicViewModel } from './grammar-path-view'
import type { GrammarTopicMark } from '@/features/learning/grammar-path'
import type { GrammarTopicExampleViewModel } from './examples/view-model'
import type { CefrLevel } from '@/lib/payload/fields'
import type { RichTextValue } from '@/lib/payload/fields'
import type {
  LearnerSupportViewModel,
  WordBrowseTopicViewModel,
  WordDetailRelatedWordViewModel,
} from '@/features/words/types'

export type GrammarBrowseSearchParams = Record<
  string,
  string | string[] | undefined
>

export interface GrammarBrowseFilters {
  level?: CefrLevel
  topic?: string
}

export interface GrammarBrowseRepositoryFilters {
  cefrLevel?: CefrLevel
  topicId?: number
}

/**
 * A compact reference to a grammar topic, used wherever another page links into
 * grammar without needing the full document.
 */
export interface GrammarLinkViewModel {
  cefrLevel: CefrLevel
  name: string
  slug: string
}

/** A topic another topic builds on, as its list and detail pages name it. */
export interface GrammarPrerequisiteViewModel {
  cefrLevel: CefrLevel
  englishTitle: string
  slug: string
}

export interface GrammarBrowseCardViewModel {
  category: null | string
  cefrLevel: CefrLevel
  englishTitle: string
  /** With the grammar path on: done, ready or not yet; null otherwise (the plain view). */
  mark: GrammarTopicMark | null
  /** The German title. */
  name: string
  /** Position in the learning order. */
  order: null | number
  /** `null` where they were not loaded (search results): the card says nothing about them. */
  prerequisites: GrammarPrerequisiteViewModel[] | null
  slug: string
  /** English: the summary; Bangla: the approved Bangla explanation, clipped. */
  support: LearnerSupportViewModel
  topics: WordBrowseTopicViewModel[]
}

export interface GrammarExplanationViewModel {
  /** The outside page it comes from (#97); null for one of our own. */
  credit: ExplanationCredit | null
  /** Rich text with tables. */
  text: RichTextValue
}

export interface GrammarDetailLanguageViewModel {
  commonMistakes: string[]
  /** The explanations with text, in their order. */
  explanations: GrammarExplanationViewModel[]
}

export interface GrammarOutsideLinkViewModel {
  title: string
  url: string
}

/**
 * Reverse link into the scenarios feature: the published conversations that
 * put this pattern to work.
 */
export interface GrammarDetailScenarioViewModel {
  cefrLevel: CefrLevel
  situationType: SituationType
  slug: string
  title: string
}

export interface GrammarDetailExampleViewModel {
  germanSentence: string
  support: LearnerSupportViewModel
}

export interface GrammarDetailPageViewModel {
  category: null | string
  cefrLevel: CefrLevel
  englishTitle: string
  examples: GrammarDetailExampleViewModel[]
  /** The topic's own example sentences from Wörter (#31), in Wörter's order. */
  grammarExamples: GrammarTopicExampleViewModel[]
  /** How many of them "hide vulgar and offensive words" hides (#24). */
  hiddenGrammarExamples: number
  /** The topic's exercises for the player, set by set; empty when it has none. */
  exerciseSets: GrammarExerciseSetViewModel[]
  /** Measured by Wörter: the first batch whose words cover the topic's sentences. */
  firstBatch: null | number
  /** With the grammar path on: how the learner stands on the topic; null otherwise. */
  grammarPath: GrammarPathTopicViewModel | null
  links: GrammarOutsideLinkViewModel[]
  name: string
  order: null | number
  prerequisites: GrammarPrerequisiteViewModel[]
  relatedWords: WordDetailRelatedWordViewModel[]
  scenarios: GrammarDetailScenarioViewModel[]
  /** Measured by Wörter: share of its sentences that use the topic, in percent. */
  sentenceShare: null | number
  slug: string
  summary: string
  support: {
    bangla: GrammarDetailLanguageViewModel | null
    english: GrammarDetailLanguageViewModel
  }
  topics: WordBrowseTopicViewModel[]
}

export interface GrammarBrowsePageViewModel {
  /** How many topics the list shows: all matching topics, on one page. */
  count: number
  filters: GrammarBrowseFilters
  options: {
    levels: readonly CefrLevel[]
    topics: WordBrowseTopicViewModel[]
  }
  /** In learning order. */
  topics: GrammarBrowseCardViewModel[]
}

export type GrammarBrowseCanonicalQuery = Partial<
  Record<'level' | 'topic', string>
>

export type GrammarBrowseResult =
  | { kind: 'page'; page: GrammarBrowsePageViewModel }
  | { kind: 'redirect'; query: GrammarBrowseCanonicalQuery }
