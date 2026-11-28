import type { GrammarTopic } from '@payload-types'
import type { Where } from 'payload'

import { findPublished } from '@/lib/payload'
import type { GrammarBrowseRepositoryFilters } from './types'

/** Learning order; the slug settles topics without one. */
const LEARNING_ORDER = ['order', 'slug']

export class GrammarRepository {
  constructor(private readonly find = findPublished) {}

  async findPublishedBySlug(slug: string): Promise<GrammarTopic | null> {
    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      limit: 1,
      where: {
        slug: { equals: slug },
      },
    })

    return (docs[0] as GrammarTopic | undefined) ?? null
  }

  async findPublishedByIDs(ids: number[]): Promise<GrammarTopic[]> {
    if (ids.length === 0) return []

    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      limit: ids.length,
      where: {
        id: { in: ids },
      },
    })

    return docs as GrammarTopic[]
  }

  /**
   * Every published topic's titles and level, for naming prerequisites in
   * the list; explanations are left out, they are large.
   */
  async findPublishedTitles(): Promise<GrammarTopic[]> {
    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      pagination: false,
      select: { cefrLevel: true, englishTitle: true, name: true, slug: true },
      sort: LEARNING_ORDER,
    })

    return docs as GrammarTopic[]
  }

  /**
   * Reverse lookup used by word detail pages: which published grammar topics
   * name this word as an example of their pattern.
   */
  async findPublishedByRelatedWordID(
    wordId: number,
  ): Promise<GrammarTopic[]> {
    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      pagination: false,
      sort: LEARNING_ORDER,
      where: {
        relatedWords: { in: [wordId] },
      },
    })

    return docs as GrammarTopic[]
  }

  /** Every published topic that matches the filters, in learning order. */
  async findPublishedForBrowse(
    filters: GrammarBrowseRepositoryFilters,
  ): Promise<GrammarTopic[]> {
    const clauses: Where[] = []

    if (filters.cefrLevel) {
      clauses.push({ cefrLevel: { equals: filters.cefrLevel } })
    }
    if (filters.topicId !== undefined) {
      clauses.push({ topicTags: { equals: filters.topicId } })
    }

    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      pagination: false,
      select: {
        bangla: true,
        category: true,
        cefrLevel: true,
        englishTitle: true,
        name: true,
        order: true,
        prerequisites: true,
        review: true,
        slug: true,
        summary: true,
        topicTags: true,
      },
      sort: LEARNING_ORDER,
      ...(clauses.length > 0 ? { where: { and: clauses } } : {}),
    })

    return docs as GrammarTopic[]
  }
}
