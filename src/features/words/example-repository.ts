import type { Example } from '@payload-types'

import { sentenceRecordingSelect } from '@/features/recordings/sentence-recording'
import { findPublished } from '@/lib/payload'

/**
 * The most examples one word page shows. Wörter has at most 17 per word; the
 * cap only bounds the query should an editor add many more.
 */
export const WORD_PAGE_EXAMPLE_LIMIT = 100

export class ExampleRepository {
  constructor(private readonly find = findPublished) {}

  /**
   * A word's published, active examples in Wörter's order, each with the
   * grammar topics in it (#31: their slug and titles; a topic the reader may
   * not see stays an id): one query per word page. Their Bangla is read only
   * for a reader who wants it (#43).
   */
  async findPublishedByWordID(wordID: number, { bangla = false }: { bangla?: boolean } = {}): Promise<Example[]> {
    const { docs } = await this.find('examples', {
      depth: 1,
      limit: WORD_PAGE_EXAMPLE_LIMIT,
      populate: { 'grammar-topics': { englishTitle: true, name: true, slug: true } },
      select: {
        // The read gate sees only what is selected.
        ...(bangla ? { bangla: true, review: { banglaReviewed: true } } : {}),
        english: true,
        germanSentence: true,
        grammarTopics: true,
        kind: true,
        meaningId: true,
        news: true,
        order: true,
        ...sentenceRecordingSelect,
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
