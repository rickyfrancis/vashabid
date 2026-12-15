import type { CollectionSlug, Where } from 'payload'

interface UserField {
  collection: CollectionSlug
  /** The relationship to `users`. */
  field: string
  /** It can point at other collections too, as in Payload's own collections. */
  polymorphic?: true
}

/**
 * The data that belongs to an account, by the field that names its owner:
 * deleted with it, in this order (the review log points at the review cards).
 *
 * Together with `emptiedWithAccount` this names every field that can point at
 * a user; a test compares the two lists with the Payload config.
 */
export const accountData = [
  { collection: 'exercise-results', field: 'learner' },
  { collection: 'grammar-done-marks', field: 'learner' },
  { collection: 'read-marks', field: 'learner' },
  { collection: 'progress-snapshots', field: 'learner' },
  { collection: 'review-logs', field: 'learner' },
  { collection: 'review-cards', field: 'learner' },
  { collection: 'learner-hooks', field: 'learner' },
  { collection: 'vocabulary', field: 'learner' },
  { collection: 'learner-profiles', field: 'user' },
  // How the admin area looks for an editor, the documents they have open, and an admin who has this account open.
  { collection: 'payload-preferences', field: 'user', polymorphic: true },
  { collection: 'payload-locked-documents', field: 'user', polymorphic: true },
  { collection: 'payload-locked-documents', field: 'document', polymorphic: true },
] as const satisfies readonly UserField[]

/**
 * Fields that only say who worked on a document. The document stays; the
 * foreign key (`ON DELETE SET NULL`) empties the field.
 */
export const emptiedWithAccount = [
  { collection: 'feedback', field: 'handledBy' },
  { collection: 'import-conflicts', field: 'resolvedBy' },
] as const satisfies readonly UserField[]

/** Matches the documents whose `field` names this user. */
export function namesUser({ field, polymorphic }: UserField, id: number | string): Where {
  return polymorphic
    ? { and: [{ [`${field}.relationTo`]: { equals: 'users' } }, { [`${field}.value`]: { equals: id } }] }
    : { [field]: { equals: id } }
}
