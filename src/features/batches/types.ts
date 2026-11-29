import type { CefrLevel } from '@/lib/content/cefr'
import type { WordSupportViewModel } from '@/features/words/types'
import type { WordType } from '@/features/words/constants'

/** Coverage in percent: of film and TV German (spoken) and of the news (written). */
export interface CoverageViewModel {
  spoken: number
  written: number
}

export interface BatchSummaryViewModel {
  batch: number
  /** CEFR levels reached at this batch. */
  cefrLevelsReached: CefrLevel[]
  /** Coverage of the words up to and including this batch. */
  coverage: CoverageViewModel
  /** What this batch adds to the coverage. */
  gain: CoverageViewModel
  words: number
}

export interface CefrMilestoneViewModel {
  batch: number
  /** Whether the batch is in the batch list (a seed fixture holds only a few). */
  batchListed: boolean
  cefrLevel: CefrLevel
  learntWords: number
  ratedWords: number
  /** 0–1. */
  share: number
}

export interface BatchListPageViewModel {
  batches: BatchSummaryViewModel[]
  milestones: CefrMilestoneViewModel[]
}

export interface BatchWordViewModel {
  article: 'das' | 'der' | 'die' | null
  cefrEstimated: boolean
  cefrLevel: CefrLevel
  headword: string
  rank: number
  slug: string
  support: WordSupportViewModel
  wordType: WordType
}

export interface BatchPageViewModel {
  batch: number
  cefrLevelsReached: CefrLevel[]
  coverage: CoverageViewModel
  gain: CoverageViewModel
  /** How many of the batch's words the learner's options hide. */
  hiddenWords: number
  next: number | null
  previous: number | null
  /** How many words Wörter puts in the batch. */
  wordCount: number
  /** The batch's words in rank order. */
  words: BatchWordViewModel[]
}

/** A learner's progress through one batch ("64/100"), from the learning engine. */
export interface BatchProgressViewModel {
  batch: number
  inVocabulary: number
  total: number
}

/** A learner's progress through every batch, and their current batch. */
export interface BatchListProgressViewModel {
  batches: BatchProgressViewModel[]
  currentBatch: number | null
}
