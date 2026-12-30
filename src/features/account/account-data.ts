import type { CollectionSlug, Where } from 'payload'

import { banglaCollections } from '@/lib/content/bangla-texts'

interface UserField {
  collection: CollectionSlug
  /** The relationship to `users`. */
  field: string
  /** It can point at other collections too, as in Payload's own collections. */
  polymorphic?: true
  /** Its name in the learner's download of their data; null for what is not in it. */
  download: string | null
}

/**
 * The data that belongs to an account, by the field that names its owner:
 * deleted with it, in this order (the review log points at the review cards).
 *
 * Together with `emptiedWithAccount` this names every field that can point at
 * a user; a test compares the two lists with the Payload config.
 */
export const accountData: readonly UserField[] = [
  { collection: 'exercise-results', download: 'exerciseResults', field: 'learner' },
  { collection: 'grammar-done-marks', download: 'grammarDoneMarks', field: 'learner' },
  { collection: 'read-marks', download: 'readMarks', field: 'learner' },
  { collection: 'exam-study-marks', download: 'examStudyMarks', field: 'learner' },
  { collection: 'exam-study-attempts', download: 'examStudyAttempts', field: 'learner' },
  { collection: 'shadowed-sentences', download: 'shadowedSentences', field: 'learner' },
  // Their files go with them (`removeAccountData`).
  { collection: 'voice-samples', download: 'voiceSamples', field: 'learner' },
  { collection: 'exam-attempts', download: 'examAttempts', field: 'learner' },
  // After the answer sheets done of them: a test with sheets stays. Prepared tests have no learner.
  { collection: 'exam-outside-tests', download: 'examOutsideTests', field: 'learner' },
  { collection: 'exam-dictations', download: 'examDictations', field: 'learner' },
  // Before the letters they belong to; the photos' files go with them (`removeAccountData`).
  { collection: 'exam-letter-photos', download: 'examLetterPhotos', field: 'learner' },
  { collection: 'exam-handwritings', download: 'examHandwritings', field: 'learner' },
  { collection: 'exam-submissions', download: 'examSubmissions', field: 'learner' },
  // Before the answers they belong to; their files go with them (`removeAccountData`).
  { collection: 'exam-conversation-turns', download: 'examConversationTurns', field: 'learner' },
  { collection: 'exam-recordings', download: 'examRecordings', field: 'learner' },
  { collection: 'exam-speaking-answers', download: 'examSpeakingAnswers', field: 'learner' },
  { collection: 'exam-profiles', download: 'examProfile', field: 'learner' },
  { collection: 'progress-snapshots', download: 'progressSnapshots', field: 'learner' },
  { collection: 'review-logs', download: 'reviewLog', field: 'learner' },
  { collection: 'review-cards', download: 'reviewCards', field: 'learner' },
  { collection: 'learner-hooks', download: 'memoryHooks', field: 'learner' },
  { collection: 'vocabulary', download: 'vocabulary', field: 'learner' },
  { collection: 'learner-profiles', download: 'learnerProfile', field: 'user' },
  { collection: 'ai-usage', download: 'aiUsage', field: 'learner' },
  { collection: 'ai-consents', download: 'aiConsents', field: 'learner' },
  // Open links from emails; only the hash of their token is stored.
  { collection: 'account-links', download: null, field: 'user' },
  // The admin area's: how its lists look, the documents they have open, and an admin who has this account open.
  { collection: 'payload-preferences', download: null, field: 'user', polymorphic: true },
  { collection: 'payload-locked-documents', download: null, field: 'user', polymorphic: true },
  { collection: 'payload-locked-documents', download: null, field: 'document', polymorphic: true },
]

/**
 * Fields that only say who wrote or worked on a document. The document stays
 * and the field is emptied. `removeAccountData` empties the sender, together
 * with the address they gave; the foreign key (`ON DELETE SET NULL`) the others.
 */
export const emptiedWithAccount: readonly UserField[] = [
  { collection: 'feedback', download: 'feedback', field: 'sender' },
  { collection: 'feedback', download: null, field: 'handledBy' },
  { collection: 'import-conflicts', download: null, field: 'resolvedBy' },
  // Who reviewed a document's Bangla: it stays reviewed, by nobody.
  ...banglaCollections.map((collection) => ({ collection, download: null, field: 'review.banglaReviewedBy' })),
]

/** Matches the documents whose `field` names this user. */
export function namesUser({ field, polymorphic }: Pick<UserField, 'field' | 'polymorphic'>, id: number | string): Where {
  return polymorphic
    ? { and: [{ [`${field}.relationTo`]: { equals: 'users' } }, { [`${field}.value`]: { equals: id } }] }
    : { [field]: { equals: id } }
}
