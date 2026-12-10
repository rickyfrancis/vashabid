import type { GradedInputLink } from '@payload-types'

import { findPublished } from '@/lib/payload'

export interface GradedInputRepositoryPort {
  /** Every published, active graded-input link, in Wörter's order. */
  findPublished(): Promise<GradedInputLink[]>
}

export class GradedInputRepository implements GradedInputRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findPublished(): Promise<GradedInputLink[]> {
    const { docs } = await this.find('graded-input-links', {
      depth: 0,
      pagination: false,
      sort: ['order', 'id'],
      where: { lifecycleStatus: { equals: 'active' } },
    })
    return docs as GradedInputLink[]
  }
}
