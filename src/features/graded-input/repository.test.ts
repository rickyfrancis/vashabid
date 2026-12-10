import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { GradedInputRepository } from './repository'

describe('GradedInputRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("lists the published, active links in Wörter's order", async () => {
    await expect(new GradedInputRepository().findPublished()).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledWith('graded-input-links', {
      depth: 0,
      pagination: false,
      sort: ['order', 'id'],
      where: { lifecycleStatus: { equals: 'active' } },
    })
  })
})
