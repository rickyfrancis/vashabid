import type { FalseFriend } from '@payload-types'
import type { Where } from 'payload'

import { findPublished } from '@/lib/payload'

const active: Where = { lifecycleStatus: { equals: 'active' } }

export interface FalseFriendRepositoryPort {
  /** Every published, active false friend. */
  findPublished(): Promise<FalseFriend[]>
  /** The published, active false friends linked to this word, in Wörter's order. */
  findPublishedByWord(wordID: number): Promise<FalseFriend[]>
  /** The id of the published, active word with this slug. */
  findWordIdBySlug(slug: string): Promise<null | number>
}

export class FalseFriendRepository implements FalseFriendRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findPublished(): Promise<FalseFriend[]> {
    const { docs } = await this.find('false-friends', {
      depth: 0,
      pagination: false,
      where: active,
    })
    return docs as FalseFriend[]
  }

  async findPublishedByWord(wordID: number): Promise<FalseFriend[]> {
    const { docs } = await this.find('false-friends', {
      depth: 0,
      pagination: false,
      // Wörter's order: the first import creates them in it.
      sort: 'id',
      where: { and: [{ word: { equals: wordID } }, active] },
    })
    return docs as FalseFriend[]
  }

  async findWordIdBySlug(slug: string): Promise<null | number> {
    const { docs } = await this.find('words', {
      depth: 0,
      limit: 1,
      select: { slug: true },
      where: { and: [{ slug: { equals: slug } }, active] },
    })
    return (docs[0] as undefined | { id: number })?.id ?? null
  }
}
