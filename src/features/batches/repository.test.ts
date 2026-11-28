import { describe, expect, test, vi } from 'vitest'

import { CefrMilestonesRepository } from './repository'

function payloadWith(global: Record<string, unknown>) {
  const findGlobal = vi.fn(async () => global)
  return { findGlobal, payload: async () => ({ findGlobal }) as never }
}

const milestone = { batch: 15, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 }

describe('CefrMilestonesRepository', () => {
  test('reads the milestones as a visitor sees them: access applies, the import bookkeeping hidden', async () => {
    // A visitor's read leaves out the fingerprint (editorial fields only).
    const { findGlobal, payload } = payloadWith({ globalType: 'cefr-milestones', id: 1, milestones: [milestone] })

    const result = await new CefrMilestonesRepository(payload).find()

    expect(result?.milestones).toEqual([milestone])
    expect(findGlobal).toHaveBeenCalledWith(
      expect.objectContaining({ overrideAccess: false, slug: 'cefr-milestones' }),
    )
  })

  test('is empty before the first Wörter import wrote the milestones', async () => {
    const { payload } = payloadWith({ globalType: 'cefr-milestones', id: 1, milestones: [] })

    expect(await new CefrMilestonesRepository(payload).find()).toBeNull()
  })
})
