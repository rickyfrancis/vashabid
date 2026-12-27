import type { CollectionBeforeChangeHook } from 'payload'
import { ValidationError } from 'payload'

import { recordBanglaReview, type StoredBanglaReview } from '../../src/lib/content/bangla-status'
import { banglaTexts, type BanglaCollection } from '../../src/lib/content/bangla-texts'
import { getActivePayloadUser } from '../../src/lib/payload/access/values'

type Data = Record<string, unknown>

const isGroup = (value: unknown): value is Data => value !== null && typeof value === 'object' && !Array.isArray(value)

/** The document as the save leaves it: a partial update keeps what it omits, inside groups too. */
function savedDocument(original: Data, data: Data): Data {
  const saved: Data = { ...original }
  for (const [key, value] of Object.entries(data)) {
    saved[key] = isGroup(value) && isGroup(original[key]) ? savedDocument(original[key], value) : value
  }
  return saved
}

const reviewOf = (doc: Data): Data => (isGroup(doc.review) ? doc.review : {})

function storedRecord(doc: Data): StoredBanglaReview {
  const review = reviewOf(doc)
  const by = isGroup(review.banglaReviewedBy) ? review.banglaReviewedBy.id : review.banglaReviewedBy
  return {
    at: (review.banglaReviewedAt as null | string | undefined) ?? null,
    basis: (review.banglaSourceFingerprint as null | string | undefined) || null,
    by: typeof by === 'number' ? by : null,
    reviewed: review.banglaReviewed === true,
  }
}

/**
 * Keeps a document's Bangla status and review record (#43) on every save: the
 * admin panel, the API, the Wörter import and a restored version. The record is
 * worked out from the document as it was and as it will be, so whatever a save
 * sends for it counts for nothing.
 */
export function createBanglaReviewHook(collection: BanglaCollection): CollectionBeforeChangeHook {
  return ({ collection: config, data, originalDoc, req }) => {
    const original = (originalDoc ?? undefined) as Data | undefined
    const saved = savedDocument(original ?? {}, data)
    const user = getActivePayloadUser(req?.user)
    const reviewer = user && user.role !== 'learner' && typeof user.id === 'number' ? user.id : null

    const record = recordBanglaReview({
      next: {
        ...banglaTexts(collection, saved),
        confirmed: reviewOf(data).banglaStillFits === true,
        // A restore sends the version's own record; `saved` would hide a missing one behind the current one.
        ...(req.context?.isRestoringVersion
          ? { restoredBasis: (reviewOf(data).banglaSourceFingerprint as null | string | undefined) || null }
          : {}),
        reviewed: reviewOf(saved).banglaReviewed === true,
      },
      now: new Date().toISOString(),
      previous: original ? { ...storedRecord(original), ...banglaTexts(collection, original) } : null,
      reviewer,
    })

    if (record === 'refused') {
      throw new ValidationError({
        collection: config.slug,
        errors: [{ label: 'Bangla reviewed', message: 'There is no Bangla to mark as reviewed.', path: 'review.banglaReviewed' }],
        id: original?.id as number | undefined,
        req,
      })
    }

    return {
      ...data,
      review: {
        ...reviewOf(saved),
        banglaReviewed: record.reviewed,
        banglaReviewedAt: record.at,
        banglaReviewedBy: record.by,
        banglaSourceFingerprint: record.basis,
        banglaStatus: record.status,
        banglaStillFits: false,
      },
    }
  }
}
