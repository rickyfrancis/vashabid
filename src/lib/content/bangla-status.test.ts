import { describe, expect, test } from 'vitest'

import { banglaStatus, recordBanglaReview, type BanglaSave, type StoredBanglaReview } from './bangla-status'

describe('the Bangla status of a document', () => {
  test.each([
    ['missing', { hasBangla: false, reviewed: false }],
    ['missing', { hasBangla: false, reviewed: true }],
    ['to-review', { hasBangla: true, reviewed: false }],
    ['reviewed', { hasBangla: true, reviewed: true }],
  ] as const)('is %s', (status, state) => {
    expect(banglaStatus({ ...state, basis: 'a', source: 'a' })).toBe(status)
  })

  test('is outdated when the German or English is no longer what was reviewed', () => {
    expect(banglaStatus({ basis: 'a', hasBangla: true, reviewed: true, source: 'b' })).toBe('outdated')
  })

  test('is reviewed, not outdated, when nothing says what was reviewed (Bangla reviewed before this rule)', () => {
    expect(banglaStatus({ basis: null, hasBangla: true, reviewed: true, source: 'b' })).toBe('reviewed')
  })

  test('is to review, never outdated, while unreviewed', () => {
    expect(banglaStatus({ basis: 'a', hasBangla: true, reviewed: false, source: 'b' })).toBe('to-review')
  })
})

describe('what a save records about a Bangla review', () => {
  const now = '2027-01-05T10:00:00.000Z'
  const saved = (previous: Partial<StoredBanglaReview> & { bangla: string; source?: string }, next: Partial<BanglaSave> = {}) =>
    recordBanglaReview({
      next: {
        bangla: previous.bangla,
        reviewed: previous.reviewed ?? false,
        source: previous.source ?? 'german',
        ...next,
      },
      now,
      previous: {
        at: null,
        basis: null,
        by: null,
        reviewed: false,
        source: 'german',
        ...previous,
      },
      reviewer: 7,
    })
  const reviewedBefore = { at: '2027-01-01T00:00:00.000Z', bangla: 'রুটি', basis: 'german', by: 3, reviewed: true }

  test('marking Bangla as reviewed records who, when and what it was based on', () => {
    expect(saved({ bangla: 'রুটি' }, { reviewed: true })).toEqual({
      at: now,
      basis: 'german',
      by: 7,
      reviewed: true,
      status: 'reviewed',
    })
  })

  test('a new document saved as reviewed records the same', () => {
    const record = recordBanglaReview({ next: { bangla: 'রুটি', reviewed: true, source: 'german' }, now, previous: null, reviewer: 7 })
    expect(record).toMatchObject({ at: now, by: 7, status: 'reviewed' })
  })

  test('unreviewed Bangla records nobody', () => {
    expect(saved({ bangla: '' }, { bangla: 'রুটি' })).toEqual({ at: null, basis: null, by: null, reviewed: false, status: 'to-review' })
  })

  // A restored version says what its Bangla was reviewed against; the restore itself reviews nothing new.
  test('a restored version keeps what it was based on, so outdated Bangla stays outdated', () => {
    const restored = (previous: Parameters<typeof saved>[0], next: Partial<BanglaSave> = {}) =>
      saved(previous, { restoredBasis: 'old german', reviewed: true, source: 'german', ...next })

    expect(restored({ bangla: 'চাল', basis: 'german', reviewed: true }, { bangla: 'রুটি' })).toMatchObject({ basis: 'old german', by: 7, status: 'outdated' })
    expect(restored({ bangla: 'রুটি' })).toMatchObject({ basis: 'old german', by: 7, status: 'outdated' })
    expect(restored(reviewedBefore)).toMatchObject({ basis: 'old german', by: 3, status: 'outdated' })
    expect(restored({ bangla: 'রুটি' }, { restoredBasis: null })).toMatchObject({ basis: null, status: 'reviewed' })
    // A document ticked long ago without Bangla can still be restored.
    expect(restored({ bangla: '' }, { restoredBasis: null })).toMatchObject({ reviewed: true, status: 'missing' })
  })

  test('marking as reviewed is refused without Bangla', () => {
    expect(saved({ bangla: '' }, { reviewed: true })).toBe('refused')
    expect(recordBanglaReview({ next: { bangla: '', reviewed: true, source: 'x' }, now, previous: null, reviewer: 7 })).toBe('refused')
  })

  test('a save that leaves Bangla and review alone keeps the record', () => {
    expect(saved(reviewedBefore)).toEqual({ at: reviewedBefore.at, basis: 'german', by: 3, reviewed: true, status: 'reviewed' })
  })

  test('changing reviewed Bangla keeps it reviewed and records the new editor', () => {
    expect(saved(reviewedBefore, { bangla: 'পাউরুটি' })).toEqual({ at: now, basis: 'german', by: 7, reviewed: true, status: 'reviewed' })
  })

  test('changed German or English leaves reviewed Bangla outdated', () => {
    expect(saved(reviewedBefore, { source: 'new german' })).toMatchObject({ basis: 'german', by: 3, status: 'outdated' })
  })

  test('confirming outdated Bangla again clears the flag', () => {
    const outdated = { ...reviewedBefore, source: 'new german' }
    expect(saved(outdated, { confirmed: true })).toEqual({ at: now, basis: 'new german', by: 7, reviewed: true, status: 'reviewed' })
  })

  test('unticking and ticking again clears the flag too', () => {
    const unticked = saved({ ...reviewedBefore, source: 'new german' }, { reviewed: false })
    expect(unticked).toMatchObject({ basis: null, by: null, status: 'to-review' })
    expect(saved({ bangla: 'রুটি', source: 'new german' }, { reviewed: true })).toMatchObject({ basis: 'new german', status: 'reviewed' })
  })

  test('Bangla reviewed before the record existed stays reviewed, by nobody at no time', () => {
    const legacy = { bangla: 'রুটি', reviewed: true }
    expect(saved(legacy)).toEqual({ at: null, basis: 'german', by: null, reviewed: true, status: 'reviewed' })
    // What it was based on is taken from before the change that first moves it.
    expect(saved(legacy, { source: 'new german' })).toMatchObject({ basis: 'german', by: null, status: 'outdated' })
  })

  test('removing the Bangla takes the review with it', () => {
    expect(saved(reviewedBefore, { bangla: '' })).toEqual({ at: null, basis: null, by: null, reviewed: false, status: 'missing' })
  })

  test('a document ticked long ago without any Bangla is left ticked and counts as missing', () => {
    expect(saved({ bangla: '', reviewed: true })).toMatchObject({ reviewed: true, status: 'missing' })
  })
})
