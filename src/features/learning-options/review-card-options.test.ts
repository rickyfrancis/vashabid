import { describe, expect, test } from 'vitest'

import {
  defaultReviewCardOptions,
  profileReviewCardOptions,
  reviewCardOptionsFromForm,
} from './review-card-options'

describe('review card options (#88)', () => {
  test('shared-sentence and collocation cards are off by default, with 5 new collocation cards a day', () => {
    expect(defaultReviewCardOptions).toEqual({
      collocationCards: false,
      dailyNewCollocationCardLimit: 5,
      sharedSentenceCards: false,
    })
    expect(profileReviewCardOptions({})).toEqual(defaultReviewCardOptions)
  })

  test("a profile's stored options; an unset or invalid cap reads as the default", () => {
    expect(
      profileReviewCardOptions({ collocationCards: true, dailyNewCollocationCardLimit: 12, sharedSentenceCards: true }),
    ).toEqual({ collocationCards: true, dailyNewCollocationCardLimit: 12, sharedSentenceCards: true })
    for (const cap of [0, 51, 2.5, null, undefined]) {
      expect(profileReviewCardOptions({ dailyNewCollocationCardLimit: cap }).dailyNewCollocationCardLimit).toBe(5)
    }
  })

  test('reads the settings form: a checked box posts on; the cap from 1 to 50', () => {
    const form = new FormData()
    form.set('sharedSentenceCards', 'on')
    form.set('dailyNewCollocationCardLimit', '7')
    expect(reviewCardOptionsFromForm(form)).toEqual({
      collocationCards: false,
      dailyNewCollocationCardLimit: 7,
      sharedSentenceCards: true,
    })

    // The cap is disabled while collocation cards are off, so it is not posted: the stored one stays.
    const withoutCap = new FormData()
    expect(reviewCardOptionsFromForm(withoutCap)).toEqual({ collocationCards: false, sharedSentenceCards: false })

    for (const cap of ['0', '51', '2.5', 'many']) {
      const invalid = new FormData()
      invalid.set('dailyNewCollocationCardLimit', cap)
      expect(reviewCardOptionsFromForm(invalid)).toBeUndefined()
    }
  })
})
