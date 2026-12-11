import type { CefrLevel } from '@/lib/content/cefr'
import type { SentencePart } from './marked-sentence'

/** A grammar mistake as a page shows it: the wrong sentence with its wrong part marked, and how to put it right. */
export interface MistakeViewModel {
  /** The whole sentence corrected, where there is one. */
  correct: null | string
  /** What replaces the marked part. */
  correction: null | string
  englishMessage: null | string
  id: number
  wrong: SentencePart[]
}

/** A real learner's sentence on a topic page, with how often learners make its error at that level. */
export interface TopicLearnerErrorExampleViewModel {
  corrected: string
  /** The error type's description. */
  errorType: string
  learner: SentencePart[]
  /** Errors of the type per 100 words learners at the level wrote; null when Wörter has no figure. */
  per100Words: null | number
}

export interface TopicLearnerErrorLevelViewModel {
  examples: TopicLearnerErrorExampleViewModel[]
  level: CefrLevel
}

/** A topic page's traps (#33): its common mistakes and real learner errors. */
export interface TopicTrapsViewModel {
  /** In CEFR order. */
  learnerErrors: TopicLearnerErrorLevelViewModel[]
  mistakes: MistakeViewModel[]
}

export interface ConfusableWordLink {
  headword: string
  slug: string
}

/** The mistakes a word shares with the same other words (*schön* with *schon*). */
export interface ConfusableGroupViewModel {
  mistakes: MistakeViewModel[]
  /** The other words, linked to their pages; empty when the mistakes name no other word. */
  words: ConfusableWordLink[]
}

/** A word page's confusable words (#33). */
export interface WordConfusablesViewModel {
  /** Groups with other words first, those without last. */
  groups: ConfusableGroupViewModel[]
  headword: string
}
