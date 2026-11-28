import { describe, expect, test } from 'vitest'

import {
  defaultLearningSetup,
  learningSetupFromForm,
  parseLearningSetupCookie,
  profileLearningSetup,
  recommendedLearningSetup,
  resolveLearningSetup,
  serializeLearningSetupCookie,
  type LearningSetup,
} from './options'

const chosen: LearningSetup = {
  batch: 3,
  options: {
    batchPath: true,
    comprehensibleInput: false,
    coverageTracking: true,
    grammarPath: false,
    hideVulgarAndOffensiveWords: true,
  },
}

describe('learning options', () => {
  test('a profile created without onboarding gets the plain view: every option off, batch 1', () => {
    expect(defaultLearningSetup).toEqual({
      batch: 1,
      options: {
        batchPath: false,
        comprehensibleInput: false,
        coverageTracking: false,
        grammarPath: false,
        hideVulgarAndOffensiveWords: false,
      },
    })
  })

  test('onboarding recommends the first four options and batch 1', () => {
    expect(recommendedLearningSetup).toEqual({
      batch: 1,
      options: {
        batchPath: true,
        comprehensibleInput: true,
        coverageTracking: true,
        grammarPath: true,
        hideVulgarAndOffensiveWords: false,
      },
    })
  })
})

describe('the visitor cookie', () => {
  test('keeps the options and the current batch through a round trip', () => {
    const header = serializeLearningSetupCookie(chosen)
    const value = header.split(';')[0].split('=')[1]

    expect(parseLearningSetupCookie(value)).toEqual(chosen)
  })

  test('lasts a year on every path, like the support mode cookie', () => {
    const header = serializeLearningSetupCookie(chosen)

    expect(header).toMatch(/^vashabid_learning_options=/)
    expect(header).toContain('Max-Age=31536000')
    expect(header).toContain('Path=/')
    expect(header).toContain('SameSite=Lax')
    expect(header).not.toContain('Secure')
    expect(serializeLearningSetupCookie(chosen, true)).toContain('Secure')
  })

  test.each([
    ['missing', undefined],
    ['empty', ''],
    ['garbage', 'not-a-setup'],
    ['too few options', '1111.2'],
    ['batch zero', '11110.0'],
    ['negative batch', '11110.-4'],
    ['fractional batch', '11110.2.5'],
    ['absurd batch', '11110.99999'],
  ])('is ignored when %s', (_label, value) => {
    expect(parseLearningSetupCookie(value)).toBeUndefined()
  })
})

describe('resolveLearningSetup', () => {
  const cookie = serializeLearningSetupCookie(chosen).split(';')[0].split('=')[1]

  test('the account wins over the cookie', () => {
    const account: LearningSetup = { ...defaultLearningSetup, batch: 7 }

    expect(resolveLearningSetup(cookie, account)).toEqual(account)
  })

  test('without an account the cookie decides', () => {
    expect(resolveLearningSetup(cookie, null)).toEqual(chosen)
  })

  test('with neither, or an invalid cookie, the plain view applies', () => {
    expect(resolveLearningSetup(undefined)).toEqual(defaultLearningSetup)
    expect(resolveLearningSetup('nonsense')).toEqual(defaultLearningSetup)
  })
})

describe('learningSetupFromForm', () => {
  function form(entries: Record<string, string>) {
    const data = new FormData()
    for (const [name, value] of Object.entries(entries)) data.set(name, value)
    return data
  }

  test('reads checked options as on, missing ones as off, and the batch', () => {
    expect(
      learningSetupFromForm(
        form({
          batch: '3',
          batchPath: 'on',
          coverageTracking: 'on',
          hideVulgarAndOffensiveWords: 'on',
        }),
      ),
    ).toEqual(chosen)
  })

  test('refuses a batch that is not a positive whole number', () => {
    expect(learningSetupFromForm(form({ batch: 'zero' }))).toBeUndefined()
    expect(learningSetupFromForm(form({ batch: '0' }))).toBeUndefined()
    expect(learningSetupFromForm(form({}))).toBeUndefined()
  })
})

describe('profileLearningSetup', () => {
  test("reads a profile's stored options and starting batch", () => {
    expect(
      profileLearningSetup({
        learningOptions: { ...chosen.options },
        startingBatch: 3,
      }),
    ).toEqual(chosen)
  })

  test('reads anything unset as the plain view', () => {
    expect(profileLearningSetup({})).toEqual(defaultLearningSetup)
    expect(
      profileLearningSetup({ learningOptions: { batchPath: null }, startingBatch: null }),
    ).toEqual(defaultLearningSetup)
  })
})
