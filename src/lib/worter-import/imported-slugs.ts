import { bundleCollections, type BundleCollection, type BundleTarget } from './bundle'

/**
 * The exam import's collections (ADR 0008), in load order: they follow the
 * same re-import rules as Wörter's, but come from another folder, so they are
 * not part of a Wörter bundle.
 */
export const examCollections = ['exam-tasks', 'exam-forms', 'exam-phrases'] as const
export type ExamCollection = (typeof examCollections)[number]

/** Every collection an import writes by the re-import rules (ADR 0001). */
export const importedCollections = [...bundleCollections, ...examCollections] as const
export type ImportedCollectionSlug = BundleCollection | ExamCollection

/** What an import conflict can be on: an imported collection or an imported global. */
export type ImportedTarget = BundleTarget | ExamCollection

/** What brings a collection's content, as the admin names it. */
export function importSourceOf(target: string): 'the exam bundle' | 'Wörter' {
  return (examCollections as readonly string[]).includes(target) ? 'the exam bundle' : 'Wörter'
}
