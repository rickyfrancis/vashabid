import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { ReadingSentenceRepository } from './repository'

describe('ReadingSentenceRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("lists a batch's published, active reading sentences in Wörter's order: one query on the batch", async () => {
    await expect(new ReadingSentenceRepository().findPublishedByBatch(10)).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledTimes(1)
    expect(findPublished).toHaveBeenCalledWith(
      'reading-pool',
      expect.objectContaining({
        depth: 0,
        // A recording comes with its credit (#54).
        select: expect.objectContaining({
          // The Bangla with its review, which the read gate has to see (#43).
          bangla: true,
          review: { banglaReviewed: true },
          recordingAttributionUrl: true,
          recordingLicense: true,
          recordingSpeaker: true,
          recordingUrl: true,
        }),
        sort: ['order', 'id'],
        where: { and: [{ batch: { equals: 10 } }, { lifecycleStatus: { equals: 'active' } }] },
      }),
    )
  })
})
