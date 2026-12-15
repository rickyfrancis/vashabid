import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { ExampleRepository } from './example-repository'

describe('ExampleRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("reads a word's examples with the grammar topics in them, each topic's slug and titles only: one query", async () => {
    await expect(new ExampleRepository().findPublishedByWordID(34)).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledTimes(1)
    expect(findPublished).toHaveBeenCalledWith(
      'examples',
      expect.objectContaining({
        depth: 1,
        populate: { 'grammar-topics': { englishTitle: true, name: true, slug: true } },
        select: expect.objectContaining({
          grammarTopics: true,
          // A recording comes with its credit (#54).
          recordingAttributionUrl: true,
          recordingLicense: true,
          recordingSpeaker: true,
          recordingUrl: true,
          word: true,
        }),
        where: { and: [{ word: { equals: 34 } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    )
  })
})
