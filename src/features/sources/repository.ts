import type { Source } from '@payload-types'

import { findPublished } from '@/lib/payload'

export interface SourceRepositoryPort {
  /** Every published, active source, in Wörter's order. */
  findPublished(): Promise<Source[]>
}

export class SourceRepository implements SourceRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findPublished(): Promise<Source[]> {
    const { docs } = await this.find('sources', {
      depth: 0,
      pagination: false,
      select: { attribution: true, importKey: true, license: true, name: true, order: true, url: true },
      sort: ['order', 'id'],
      where: { lifecycleStatus: { equals: 'active' } },
    })
    return docs as Source[]
  }
}
