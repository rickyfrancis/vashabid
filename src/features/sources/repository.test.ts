import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { SourceRepository } from './repository'

describe('SourceRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5 }] })
  })

  test("lists the published, active sources in Wörter's order", async () => {
    await expect(new SourceRepository().findPublished()).resolves.toEqual([{ id: 5 }])

    expect(findPublished).toHaveBeenCalledWith('sources', {
      depth: 0,
      pagination: false,
      select: { attribution: true, importKey: true, license: true, name: true, order: true, url: true },
      sort: ['order', 'id'],
      where: { lifecycleStatus: { equals: 'active' } },
    })
  })
})
