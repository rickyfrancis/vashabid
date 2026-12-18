import { describe, expect, test, vi } from 'vitest'

import { LearningOptionsService } from './service'
import { recommendedLearningSetup, type LearningSetup } from './options'

const chosen: LearningSetup = {
  batch: 5,
  options: { ...recommendedLearningSetup.options, hideVulgarAndOffensiveWords: true },
}

function startingBatches() {
  return { apply: vi.fn().mockResolvedValue(undefined) }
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

    const result = await new LearningOptionsService(repository, startingBatches()).save(chosen, learner)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).toHaveBeenCalledWith(
      3,
      { learningOptions: chosen.options, startingBatch: 5 },
      { headers: undefined, user: learner.user },
    )
  })

  test("a visitor's options are only handed back, for the cookie", async () => {
    const repository = profiles(null)

    const result = await new LearningOptionsService(repository, startingBatches()).save(chosen, null)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.findByUser).not.toHaveBeenCalled()
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test('a signed-in account without a profile yet keeps the options in the cookie only', async () => {
    const repository = profiles(null)

    const result = await new LearningOptionsService(repository, startingBatches()).save(chosen, learner)

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test("a learner's starting batch is applied to their vocabulary", async () => {
    const starting = startingBatches()

    await new LearningOptionsService(profiles({ id: 3 }), starting).save(chosen, learner)

    expect(starting.apply).toHaveBeenCalledWith(learner.user, 5)
  })

  test("a visitor's batch is their current batch: nothing is added", async () => {
    const starting = startingBatches()

    await new LearningOptionsService(profiles(null), starting).save(chosen, null)
    await new LearningOptionsService(profiles(null), starting).save(chosen, learner)

    expect(starting.apply).not.toHaveBeenCalled()
  })

  test("a learner's daily new-word limit is stored with the options", async () => {
    const repository = profiles({ id: 3 })

    const result = await new LearningOptionsService(repository, startingBatches()).save(
      { ...chosen, dailyNewWordLimit: 35 },
      learner,
    )

    expect(result).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).toHaveBeenCalledWith(
      3,
      { dailyNewWordLimit: 35, learningOptions: chosen.options, startingBatch: 5 },
      { headers: undefined, user: learner.user },
    )
  })

  test.each([0, 201, 2.5])('refuses a daily new-word limit of %s', async (dailyNewWordLimit) => {
    const repository = profiles({ id: 3 })

    const result = await new LearningOptionsService(repository, startingBatches()).save(
      { ...chosen, dailyNewWordLimit },
      learner,
    )

    expect(result).toEqual({ kind: 'invalid' })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test("a learner's phrase card options (#147) are stored with the options", async () => {
    const repository = profiles({ id: 3 })
    const examCards = { dailyNewPhraseCardLimit: 8, phrasePurposesOff: ['complain'] }

    expect(await new LearningOptionsService(repository, startingBatches()).save({ ...chosen, examCards }, learner)).toEqual({ kind: 'success', setup: chosen })
    expect(repository.updateLearningOptions).toHaveBeenCalledWith(
      3,
      { ...examCards, learningOptions: chosen.options, startingBatch: 5 },
      { headers: undefined, user: learner.user },
    )
  })

  test.each([
    { dailyNewPhraseCardLimit: 51, phrasePurposesOff: [] },
    { dailyNewPhraseCardLimit: 0, phrasePurposesOff: [] },
    { dailyNewPhraseCardLimit: 5, phrasePurposesOff: ['grumble'] },
  ])('refuses phrase card options %o', async (examCards) => {
    const repository = profiles({ id: 3 })
    expect(await new LearningOptionsService(repository, startingBatches()).save({ ...chosen, examCards }, learner)).toEqual({ kind: 'invalid' })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })

  test('refuses an invalid submission without writing anything', async () => {
    const repository = profiles({ id: 3 })

    const result = await new LearningOptionsService(repository, startingBatches()).save(
      { ...chosen, batch: -1 },
      learner,
    )

    expect(result).toEqual({ kind: 'invalid' })
    expect(repository.updateLearningOptions).not.toHaveBeenCalled()
  })
})
