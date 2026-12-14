import { describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from './options'
import { LearningOptionsService } from './service'

// Saving the review card options (#88) with the settings page.

function profiles() {
  return {
    findByUser: vi.fn().mockResolvedValue({ id: 3 }),
    updateLearningOptions: vi.fn().mockResolvedValue(undefined),
  }
}

const startingBatch = { apply: vi.fn().mockResolvedValue(undefined) }
const learner = { headers: undefined, user: { id: 7 }, userId: 7 }

describe('saving the review card options', () => {
  test("a learner's options and the cap go to their profile", async () => {
    const repository = profiles()

    const result = await new LearningOptionsService(repository, startingBatch).save(
      {
        ...defaultLearningSetup,
        reviewCards: { collocationCards: true, dailyNewCollocationCardLimit: 9, sharedSentenceCards: true },
      },
      learner,
    )

    expect(result).toEqual({ kind: 'success', setup: defaultLearningSetup })
    expect(repository.updateLearningOptions).toHaveBeenCalledWith(
      3,
      {
        collocationCards: true,
        dailyNewCollocationCardLimit: 9,
        learningOptions: defaultLearningSetup.options,
        sharedSentenceCards: true,
        startingBatch: 1,
      },
      { headers: undefined, user: learner.user },
    )
  })

  test('without a cap (its field disabled) the stored one stays', async () => {
    const repository = profiles()

    await new LearningOptionsService(repository, startingBatch).save(
      { ...defaultLearningSetup, reviewCards: { collocationCards: false, sharedSentenceCards: true } },
      learner,
    )

    expect(repository.updateLearningOptions.mock.calls[0][1]).toEqual({
      collocationCards: false,
      learningOptions: defaultLearningSetup.options,
      sharedSentenceCards: true,
      startingBatch: 1,
    })
  })

  test('a cap out of range is refused', async () => {
    const repository = profiles()

    for (const cap of [0, 51, 1.5]) {
      expect(
        await new LearningOptionsService(repository, startingBatch).save(
          { ...defaultLearningSetup, reviewCards: { collocationCards: true, dailyNewCollocationCardLimit: cap, sharedSentenceCards: false } },
          learner,
        ),
      ).toEqual({ kind: 'invalid' })
    }
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })
})
