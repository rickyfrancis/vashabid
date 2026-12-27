import { describe, expect, test } from 'vitest'

import { reviewedBangla } from './reviewed-bangla'

describe('the Bangla a learner is shown', () => {
  const review = { banglaReviewed: true }

  test('is the reviewed text, trimmed', () => {
    expect(reviewedBangla({ review }, '  রুটি আছে ')).toBe('রুটি আছে')
  })

  test.each([{}, { review: null }, { review: { banglaReviewed: false } }])('is none of an unreviewed document: %j', (doc) => {
    expect(reviewedBangla(doc, 'রুটি আছে')).toBeNull()
  })

  test.each([null, undefined, '   '])('is none where there is none: %j', (text) => {
    expect(reviewedBangla({ review }, text)).toBeNull()
  })
})
