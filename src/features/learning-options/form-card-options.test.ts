import { describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from './options'
import { formCardOptionsFromForm, profileFormCardOptions } from './review-card-options'
import { LearningOptionsService } from './service'

// The learning option "Form cards" (#93): off by default, with its own daily limit.

describe('the form card option', () => {
  test('off by default, with 5 new form cards a day', () => {
    expect(profileFormCardOptions({})).toEqual({ dailyNewFormCardLimit: 5, formCards: false })
  })

  test("a profile's stored option and limit; an unset or invalid limit reads as 5", () => {
    expect(profileFormCardOptions({ dailyNewFormCardLimit: 12, formCards: true })).toEqual({
      dailyNewFormCardLimit: 12,
      formCards: true,
    })
    for (const limit of [0, 51, 2.5, null, undefined]) {
      expect(profileFormCardOptions({ dailyNewFormCardLimit: limit }).dailyNewFormCardLimit).toBe(5)
    }
  })

  test('reads the settings form: a checked box posts on; the limit from 1 to 50, absent while its field is disabled', () => {
    const on = new FormData()
    on.set('formCards', 'on')
    on.set('dailyNewFormCardLimit', '7')
    expect(formCardOptionsFromForm(on)).toEqual({ dailyNewFormCardLimit: 7, formCards: true })

    expect(formCardOptionsFromForm(new FormData())).toEqual({ formCards: false })

    for (const limit of ['0', '51', '2.5', 'many']) {
      const invalid = new FormData()
      invalid.set('dailyNewFormCardLimit', limit)
      expect(formCardOptionsFromForm(invalid)).toBeUndefined()
    }
  })
})

describe('saving the form card option', () => {
  const learner = { headers: undefined, user: { id: 7 }, userId: 7 }
  const others = { collocationCards: false, sharedSentenceCards: false }
  const service = () => {
    const profiles = {
      findByUser: vi.fn().mockResolvedValue({ id: 3 }),
      updateLearningOptions: vi.fn().mockResolvedValue(undefined),
    }
    return { profiles, service: new LearningOptionsService(profiles, { apply: vi.fn().mockResolvedValue(undefined) }) }
  }

  test("the option and its limit go to the learner's profile; switched off, the stored limit stays", async () => {
    const { profiles, service: options } = service()

    await options.save(
      { ...defaultLearningSetup, reviewCards: { ...others, dailyNewFormCardLimit: 9, formCards: true } },
      learner,
    )
    await options.save({ ...defaultLearningSetup, reviewCards: { ...others, formCards: false } }, learner)

    expect(profiles.updateLearningOptions.mock.calls[0][1]).toMatchObject({ dailyNewFormCardLimit: 9, formCards: true })
    expect(profiles.updateLearningOptions.mock.calls[1][1]).toMatchObject({ formCards: false })
    expect(profiles.updateLearningOptions.mock.calls[1][1]).not.toHaveProperty('dailyNewFormCardLimit')
  })

  test('a limit out of range is refused', async () => {
    const { profiles, service: options } = service()

    for (const limit of [0, 51, 1.5]) {
      expect(
        await options.save(
          { ...defaultLearningSetup, reviewCards: { ...others, dailyNewFormCardLimit: limit, formCards: true } },
          learner,
        ),
      ).toEqual({ kind: 'invalid' })
    }
    expect(profiles.updateLearningOptions).not.toHaveBeenCalled()
  })
})
