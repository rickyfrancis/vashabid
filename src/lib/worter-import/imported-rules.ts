import type { BundleCollection } from './bundle'
import { importedBatches } from './batches'
import { importedExamples } from './examples'
import { importedFalseFriends } from './false-friends'
import { importedGenderRules } from './gender-rules'
import { importedGradedInputLinks } from './graded-input-links'
import { importedGrammarExercises } from './grammar-exercises'
import { importedGrammarMistakes } from './grammar-mistakes'
import { importedGrammarTopics } from './grammar-topics'
import type { ImportedCollection } from './imported-collection'
import { importedLearnerErrors } from './learner-errors'
import { importedPhrases } from './phrases'
import { importedReadingPool } from './reading-pool'
import { importedTopicTags } from './topic-tags'
import { importedWords } from './words'

type AnyImportedCollection = ImportedCollection<{ importKey: string }>

/**
 * Every imported collection's declaration, by slug, for what works on a
 * stored document outside a load: the conflict actions and the admin's
 * conflict view read the imported fields with it. A grammar topic's
 * prerequisites are resolved only when it is loaded; reading needs no ids.
 */
export const importedCollectionRules = {
  batches: importedBatches,
  examples: importedExamples,
  'false-friends': importedFalseFriends,
  'gender-rules': importedGenderRules,
  'graded-input-links': importedGradedInputLinks,
  'grammar-exercises': importedGrammarExercises,
  'grammar-mistakes': importedGrammarMistakes,
  'grammar-topics': importedGrammarTopics(new Map()),
  'learner-errors': importedLearnerErrors,
  phrases: importedPhrases,
  'reading-pool': importedReadingPool,
  'topic-tags': importedTopicTags,
  words: importedWords,
} satisfies Record<BundleCollection, { collection: BundleCollection }>

export function rulesOf(collection: BundleCollection): AnyImportedCollection {
  return importedCollectionRules[collection] as unknown as AnyImportedCollection
}
