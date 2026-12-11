import type { FalseFriend } from '@payload-types'

import { findPublished } from '@/lib/payload'

export interface FalseFriendRepositoryPort {
  /** Every published, active false friend. */
  findPublished(): Promise<FalseFriend[]>
}

export class FalseFriendRepository implements FalseFriendRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findPublished(): Promise<FalseFriend[]> {
    const { docs } = await this.find('false-friends', {
      depth: 0,
      pagination: false,
      where: { lifecycleStatus: { equals: 'active' } },
    })
    return docs as FalseFriend[]
  }
}
