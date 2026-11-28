import type { WordType, WordUsageLabel } from '@/features/words/constants'
import type { CefrLevel } from '@/lib/content/cefr'
import type { PreparedGenderRule } from './gender-rules'
import type { PreparedWordForms } from './word-forms'

/**
 * A prepared bundle: what prepare writes and load reads. One list per target
 * collection plus the manifest. A later issue adds a collection by adding one
 * key here, one file in the bundle directory and one loader step.
 */
export interface PreparedBundle {
  collections: PreparedCollections
  manifest: BundleManifest
}

export interface PreparedCollections {
  'gender-rules': PreparedGenderRule[]
  words: PreparedWord[]
}

export type BundleCollection = keyof PreparedCollections

/** In load order: a collection comes after the ones its relations point at. */
export const bundleCollections = ['gender-rules', 'words'] as const satisfies readonly BundleCollection[]

export interface BundleManifest {
  /** Rows per target collection, checked against what load stored. */
  counts: Record<BundleCollection, number>
  /** SHA-256 of the Wörter file the bundle was prepared from. */
  sourceSha256: string
  /** The Wörter release tag, or `local:<sha-prefix>` for a local file. */
  worterVersion: string
}

/** A word's fields as the Wörter import writes them; its forms (#20) in their own module. */
export interface PreparedWord extends PreparedWordForms {
  batch: number
  cefrEstimated: boolean
  cefrLevel: CefrLevel
  /** English terms, most common first. */
  englishTerms: string[]
  gender: 'das' | 'der' | 'die' | null
  headword: string
  /** Lemma and part of speech: the word's identity across Wörter imports. */
  importKey: string
  lemma: string
  rank: number
  slug: string
  usageLabels: WordUsageLabel[]
  wordType: WordType
}

export function wordImportKey(lemma: string, wordType: WordType): string {
  return `${lemma}|${wordType}`
}
