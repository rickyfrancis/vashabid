import { describe, expect, test, vi } from 'vitest'

import { LearningOptionsService } from './service'
import { recommendedLearningSetup, type LearningSetup } from './options'

const chosen: LearningSetup = {
  batch: 5,
  options: { ...recommendedLearningSetup.options, hideVulgarAndOffensiveWords: true },
}

function profiles(existing: { id: number } | null) {
  return {
    findByUser: vi.fn().mockResolvedValue(existing),
    updateLearningOptions: vi.fn().mockResolvedValue(undefined),
  }
}

const learner = { headers: undefined, user: { id: 7 }, userId: 7 }

describe('LearningOptionsService.save', () => {
  test("a learner's options and starting batch are stored on their profile", async () => {
    const repository = profiles({ id: 3 })

    const result = await new LearningOptionsService(repository).save(chosen, learner)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).toHaveBeenCalledWith(
      3,
      { learningOptions: chosen.options, startingBatch: 5 },
      { headers: undefined, user: learner.user },
    )
  })

  test("a visitor's options are only handed back, for the cookie", async () => {
    const repository = profiles(null)

    const result = await new LearningOptionsService(repository).save(chosen, null)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.findByUser).not.toHaveBeenCalled()
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test('a signed-in account without a profile yet keeps the options in the cookie only', async () => {
    const repository = profiles(null)

    const result = await new LearningOptionsService(repository).save(chosen, learner)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test('refuses an invalid submission without writing anything', async () => {
    const repository = profiles({ id: 3 })

    const result = await new LearningOptionsService(repository).save(
      { ...chosen, batch: -1 },
      learner,
    )

    expect(result).toEqual({ kind: 'invalid' })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })
})
