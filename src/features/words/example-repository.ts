import type { Example } from '@payload-types'

import { findPublished } from '@/lib/payload'

/**
 * The most examples one word page shows. Wörter has at most 17 per word; the
 * cap only bounds the query should an editor add many more.
 */
export const WORD_PAGE_EXAMPLE_LIMIT = 100

export class ExampleRepository {
  constructor(private readonly find = findPublished) {}

  /** A word's published, active examples in Wörter's order: one query per word page. */
  async findPublishedByWordID(wordID: number): Promise<Example[]> {
    const { docs } = await this.find('examples', {
      depth: 0,
      limit: WORD_PAGE_EXAMPLE_LIMIT,
      select: {
        english: true,
        germanSentence: true,
        kind: true,
        meaningId: true,
        news: true,
        order: true,
        recordingUrl: true,
        tokenLinks: true,
        word: true,
      },
      sort: ['order', 'id'],
      where: {
        and: [{ word: { equals: wordID } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })

    return docs as Example[]
  }
}
