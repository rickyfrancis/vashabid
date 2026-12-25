import { bundleCollections, type BundleCollection, type BundleTarget } from './bundle'

/**
 * The exam import's collections (ADR 0008), in load order: they follow the
 * same re-import rules as Wörter's, but come from another folder, so they are
 * not part of a Wörter bundle.
 */
export const examCollections = ['exam-tasks', 'exam-forms', 'exam-phrases', 'exam-study-letters', 'exam-strategy-pages'] as const
export type ExamCollection = (typeof examCollections)[number]

/** The exam word list's one collection (#145): the same rules, from a file of its own. */
export const examWordListCollection = 'exam-list-entries'
export type ExamWordListCollection = typeof examWordListCollection

/** The catalogue of the test "Leben in Deutschland" (#152): the same rules, from a folder of its own. */
export const lidCatalogueCollection = 'lid-questions'
export type LidCatalogueCollection = typeof lidCatalogueCollection

/** Every collection an import writes by the re-import rules (ADR 0001). */
export const importedCollections = [...bundleCollections, ...examCollections, examWordListCollection, lidCatalogueCollection] as const
export type ImportedCollectionSlug = BundleCollection | ExamCollection | ExamWordListCollection | LidCatalogueCollection

/**
 * The collections whose documents are each for one exam (#214): their import keys are unique within an exam only, so
 * two exams may hold the same key.
 */
const collectionsWithExam: readonly string[] = [...examCollections, examWordListCollection, lidCatalogueCollection]
export const hasExam = (target: string): boolean => collectionsWithExam.includes(target)

/** What an import conflict can be on: an imported collection or an imported global. */
export type ImportedTarget = BundleTarget | ExamCollection | ExamWordListCollection | LidCatalogueCollection

/** What brings a collection's content, as the admin names it. */
export function importSourceOf(target: string): 'the exam bundle' | 'the exam word list' | 'the question catalogue' | 'Wörter' {
  if (target === examWordListCollection) return 'the exam word list'
  if (target === lidCatalogueCollection) return 'the question catalogue'
  return (examCollections as readonly string[]).includes(target) ? 'the exam bundle' : 'Wörter'
}
