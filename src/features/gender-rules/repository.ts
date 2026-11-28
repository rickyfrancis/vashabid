import type { GenderRule } from '@payload-types'

import { findPublished } from '@/lib/payload'

/** Published, active gender rules. */
export class GenderRuleRepository {
  constructor(private readonly find = findPublished) {}

  async findPublishedByIDs(ids: number[]): Promise<GenderRule[]> {
    if (ids.length === 0) return []

    const { docs } = await this.find('gender-rules', {
      depth: 0,
      limit: ids.length,
      where: {
        and: [{ id: { in: ids } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })

    return docs as GenderRule[]
  }

  /** Every rule, the endings most list words have first. */
  async findAllPublished(): Promise<GenderRule[]> {
    const { docs } = await this.find('gender-rules', {
      depth: 0,
      pagination: false,
      sort: ['-listWords', 'ending'],
      where: { lifecycleStatus: { equals: 'active' } },
    })

    return docs as GenderRule[]
  }
}
