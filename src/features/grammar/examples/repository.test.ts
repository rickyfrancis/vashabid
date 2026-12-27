import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { GrammarExampleRepository } from './repository'

describe('GrammarExampleRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("lists a topic's own published, active examples in Wörter's order: one query", async () => {
    await expect(new GrammarExampleRepository().findPublishedByGrammarTopicID(3)).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledTimes(1)
    expect(findPublished).toHaveBeenCalledWith('examples', {
      depth: 0,
      limit: 100,
      select: {
        // The Bangla with its review, which the read gate has to see (#43).
        bangla: true,
        review: { banglaReviewed: true },
        english: true,
        germanSentence: true,
        order: true,
        // A recording comes with its credit (#54).
        recordingAttributionUrl: true,
        recordingLicense: true,
        recordingSpeaker: true,
        recordingUrl: true,
        tokenLinks: true,
      },
      sort: ['order', 'id'],
      where: { and: [{ grammarTopic: { equals: 3 } }, { lifecycleStatus: { equals: 'active' } }] },
    })
  })
})
