import { importedExamForms, importedExamPhrases, importedExamStrategyPages, importedExamStudyLetters, importedExamTasks } from '../exam-import/imported-exam'
import { importedListEntries } from '../exam-word-list/imported-list'
import { importedLidQuestions } from '../lid-import/imported-questions'
import type { BundleGlobal } from './bundle'
import { importedCefrMilestones } from './cefr-milestones'
import { importedBatches } from './batches'
import { importedExamples } from './examples'
import { importedFalseFriends } from './false-friends'
import { importedGenderRules } from './gender-rules'
import { importedGradedInputLinks } from './graded-input-links'
import { importedGrammarExercises } from './grammar-exercises'
import { importedGrammarMistakes } from './grammar-mistakes'
import { importedGrammarTopics } from './grammar-topics'
import type { ImportedCollection } from './imported-collection'
import type { ImportedCollectionSlug } from './imported-slugs'
import { importedLearnerErrors } from './learner-errors'
import { importedPhrases } from './phrases'
import { importedReadingPool } from './reading-pool'
import { importedSources } from './sources'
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
  'exam-forms': importedExamForms,
  'exam-phrases': importedExamPhrases,
  'exam-strategy-pages': importedExamStrategyPages,
  'exam-study-letters': importedExamStudyLetters,
  'exam-list-entries': importedListEntries,
  'exam-tasks': importedExamTasks,
  examples: importedExamples,
  'false-friends': importedFalseFriends,
  'gender-rules': importedGenderRules,
  'graded-input-links': importedGradedInputLinks,
  'grammar-exercises': importedGrammarExercises,
  'grammar-mistakes': importedGrammarMistakes,
  'grammar-topics': importedGrammarTopics(new Map()),
  'learner-errors': importedLearnerErrors,
  'lid-questions': importedLidQuestions,
  phrases: importedPhrases,
  'reading-pool': importedReadingPool,
  sources: importedSources,
  'topic-tags': importedTopicTags,
  words: importedWords,
} satisfies Record<ImportedCollectionSlug, { collection: ImportedCollectionSlug }>

export function rulesOf(collection: ImportedCollectionSlug): AnyImportedCollection {
  return importedCollectionRules[collection] as unknown as AnyImportedCollection
}

/**
 * The imported globals that take part in the re-import rules, so can have an
 * import conflict. The outside link templates don't: editors own them once
 * filled.
 */
export const importedGlobalRules = {
  'cefr-milestones': importedCefrMilestones,
} satisfies Partial<Record<BundleGlobal, { global: BundleGlobal }>>

export type ConflictedGlobal = keyof typeof importedGlobalRules

export function isConflictedGlobal(target: string): target is ConflictedGlobal {
  return Object.hasOwn(importedGlobalRules, target)
}
