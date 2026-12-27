/**
 * Where a document's Bangla stands (#43), worked out and never typed in:
 * **missing** (no Bangla), **to review**, **reviewed**, or **outdated**:
 * reviewed, but the German or English it was based on has changed since.
 */
export const banglaStatuses = ['missing', 'to-review', 'reviewed', 'outdated'] as const
export type BanglaStatus = (typeof banglaStatuses)[number]

export const banglaStatusNames: Record<BanglaStatus, string> = {
  missing: 'Missing',
  outdated: 'Outdated',
  reviewed: 'Reviewed',
  'to-review': 'To review',
}

interface BanglaState {
  /** The fingerprint of the German and English texts the review was based on; null when nothing says. */
  basis: null | string
  hasBangla: boolean
  reviewed: boolean
  /** The fingerprint of the German and English texts as they are now. */
  source: string
}

export function banglaStatus({ basis, hasBangla, reviewed, source }: BanglaState): BanglaStatus {
  if (!hasBangla) return 'missing'
  if (!reviewed) return 'to-review'
  return basis !== null && basis !== source ? 'outdated' : 'reviewed'
}

/** What is stored about a document's Bangla review. Reviewer and time are the server's to write. */
export interface StoredBanglaReview {
  at: null | string
  basis: null | string
  by: null | number
  reviewed: boolean
}

/** A document as a save leaves it, as far as the review cares. */
export interface BanglaSave {
  /** The Bangla texts in one comparable string; empty when there are none. */
  bangla: string
  /** The editor says outdated Bangla still fits. */
  confirmed?: boolean
  /** Given when the save brings back an earlier version: what that version's review was based on. */
  restoredBasis?: null | string
  reviewed: boolean
  /** The fingerprint of the German and English texts. */
  source: string
}

const unreviewed = { at: null, basis: null, by: null, reviewed: false } as const

/**
 * What a save records about a document's Bangla review, or `'refused'` when it
 * marks Bangla as reviewed that isn't there.
 *
 * Marking as reviewed, confirming it again and changing reviewed Bangla record
 * the reviewer, the time and what it was based on, as editors are the
 * reviewers. Any other save keeps the record. Bangla reviewed before there was
 * a record keeps nobody and no time, and counts as based on the German and
 * English from before the save.
 *
 * A restored version keeps what it was based on, so Bangla that was outdated
 * comes back outdated; restoring is never refused.
 */
export function recordBanglaReview({
  next,
  now,
  previous,
  reviewer,
}: {
  next: BanglaSave
  now: string
  previous: (StoredBanglaReview & Pick<BanglaSave, 'bangla' | 'source'>) | null
  reviewer: null | number
}): (StoredBanglaReview & { status: BanglaStatus }) | 'refused' {
  const hasBangla = next.bangla !== ''
  const marking = next.reviewed && (!previous?.reviewed || next.confirmed === true)
  const restoring = next.restoredBasis !== undefined
  if (marking && !hasBangla && !restoring) return 'refused'

  const removed = !hasBangla && Boolean(previous?.bangla)
  const record = ((): StoredBanglaReview => {
    if (!next.reviewed || removed) return unreviewed
    if (marking || !previous || previous.bangla !== next.bangla) {
      return hasBangla ? { at: now, basis: next.source, by: reviewer, reviewed: true } : { ...unreviewed, reviewed: true }
    }
    const { at, basis, by } = previous
    return { at, basis: basis ?? (hasBangla ? previous.source : null), by, reviewed: true }
  })()

  const basis = restoring && record.reviewed ? next.restoredBasis! : record.basis
  const status = banglaStatus({ basis, hasBangla, reviewed: record.reviewed, source: next.source })
  return { ...record, basis, status }
}
