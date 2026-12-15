import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { GrammarExerciseRepository } from './repository'

describe('GrammarExerciseRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("lists a topic's published exercises in their order, without the import's bookkeeping", async () => {
    await expect(new GrammarExerciseRepository().findPublishedByTopicID(3)).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledWith('grammar-exercises', {
      depth: 0,
      pagination: false,
      select: {
        answers: true,
        cefrLevel: true,
        exerciseType: true,
        grading: true,
        hint: true,
        instructions: true,
        options: true,
        order: true,
        prompt: true,
        set: true,
        sourceAuthor: true,
        sourceLicense: true,
        sourceUrl: true,
      },
      sort: ['order'],
      where: { topic: { equals: 3 } },
    })
  })
})
