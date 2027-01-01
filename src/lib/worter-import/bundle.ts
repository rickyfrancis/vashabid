import type { WordType, WordUsageLabel } from '@/features/words/constants'
import type { CefrLevel } from '@/lib/content/cefr'
import type { PreparedWordMeanings } from './meanings'
import type { PreparedWordRelations } from './word-relations'
import type { PreparedBatch } from './batches'
import type { PreparedCefrMilestones } from './cefr-milestones'
import type { PreparedOutsideLinks } from './outside-links'
import type { PreparedGenderRule } from './gender-rules'
import type { PreparedVerbForms } from './verb-forms'
import type { PreparedWordForms } from './word-forms'
import type { PreparedWordMeasures } from './word-measures'
import type { PreparedGrammarTopic } from './grammar-topics'
import type { PreparedGrammarExercise } from './grammar-exercises'
import type { PreparedGrammarMistake } from './grammar-mistakes'
import type { PreparedLearnerError } from './learner-errors'
import type { PreparedFalseFriend } from './false-friends'
import type { PreparedExample } from './examples'
import type { PreparedReadingSentence } from './reading-pool'
import type { PreparedGradedInputLink } from './graded-input-links'
import type { PreparedTopicTag } from './topic-tags'
import type { PreparedPhrase } from './phrases'
import type { PreparedSource } from './sources'
import type { PreparedWordMainPhrase } from './main-phrases'
import type { PreparedWordPronunciation } from './pronunciation'
import type { PreparedDetailedWordTypes } from './detailed-word-types'
import type { ScoreAgreement } from './token-links'

/**
 * A prepared bundle: what prepare writes and load reads. One list per target
 * collection plus the manifest. A later issue adds a collection by adding one
 * key here, one file in the bundle directory and one loader step.
 */
export interface PreparedBundle {
  collections: PreparedCollections
  /** One document per target global. */
  globals: PreparedGlobals
  manifest: BundleManifest
}

export interface PreparedCollections {
  'gender-rules': PreparedGenderRule[]
  'topic-tags': PreparedTopicTag[]
  words: PreparedWord[]
  batches: PreparedBatch[]
  'grammar-topics': PreparedGrammarTopic[]
  'grammar-exercises': PreparedGrammarExercise[]
  'grammar-mistakes': PreparedGrammarMistake[]
  'learner-errors': PreparedLearnerError[]
  'false-friends': PreparedFalseFriend[]
  examples: PreparedExample[]
  'reading-pool': PreparedReadingSentence[]
  'graded-input-links': PreparedGradedInputLink[]
  phrases: PreparedPhrase[]
  sources: PreparedSource[]
}

export type BundleCollection = keyof PreparedCollections

/** In load order: a collection comes after the ones its relations point at. */
export const bundleCollections = [
  'gender-rules',
  'topic-tags',
  'words',
  'batches',
  'grammar-topics',
  'grammar-exercises',
  'grammar-mistakes',
  'learner-errors',
  'false-friends',
  'examples',
  'reading-pool',
  'graded-input-links',
  'phrases',
  'sources',
] as const satisfies readonly BundleCollection[]

/** Globals the import writes: each is one imported document. */
export interface PreparedGlobals {
  'cefr-milestones': PreparedCefrMilestones
  'outside-links': PreparedOutsideLinks
}

export type BundleGlobal = keyof PreparedGlobals

export const bundleGlobals = ['cefr-milestones', 'outside-links'] as const satisfies readonly BundleGlobal[]

/** What an import run counts: every target collection and global. */
export type BundleTarget = BundleCollection | BundleGlobal

export const bundleTargets = [...bundleCollections, ...bundleGlobals] as const

export interface BundleManifest {
  /** Rows per target collection (one per global), checked against what load stored. */
  counts: Record<BundleTarget, number>
  /** The token linker's agreement with Wörter's stored i+1 scores (#24); absent in earlier bundles. */
  scoreAgreement?: ScoreAgreement
  /** SHA-256 of the Wörter file the bundle was prepared from. */
  sourceSha256: string
  /**
   * A subset of Wörter (the seed fixture): content missing from it says
   * nothing about Wörter, so its load archives nothing. Absent in bundles
   * prepared before #61, which are full imports.
   */
  subset?: boolean
  /** The Wörter release tag, or `local:<sha-prefix>` for a local file. */
  worterVersion: string
}

/** A word's fields as the Wörter import writes them; its forms (#20) and meanings (#22) in their own modules. */
export interface PreparedWord
  extends PreparedWordForms,
    PreparedWordMeanings,
    PreparedWordRelations,
    PreparedWordMainPhrase,
    PreparedWordPronunciation,
    PreparedDetailedWordTypes {
  /** A verb's forms and valency (#21), in their own module. */
  verb?: PreparedVerbForms
  batch: number
  cefrEstimated: boolean
  cefrLevel: CefrLevel
  /** English terms, most common first. */
  englishTerms: string[]
  /**
   * The forms Wörter saw the word in (lower-case, a measured figure): the
   * token linker reads them (#24). Absent in bundles prepared before.
   */
  formsSeen?: string[]
  gender: 'das' | 'der' | 'die' | null
  headword: string
  /** Lemma and part of speech: the word's identity across Wörter imports. */
  importKey: string
  lemma: string
  /** Measured figures and coverage shares (read-only in the admin). */
  measures: PreparedWordMeasures
  rank: number
  slug: string
  usageLabels: WordUsageLabel[]
  wordType: WordType
}

export function wordImportKey(lemma: string, wordType: WordType): string {
  return `${lemma}|${wordType}`
}
