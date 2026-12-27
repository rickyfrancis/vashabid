import type { Example } from '@payload-types'

import { sentenceRecordingSelect } from '@/features/recordings/sentence-recording'
import { findPublished } from '@/lib/payload'

/** The most examples a topic page shows. Wörter has 10 per topic; the cap only bounds the query. */
export const TOPIC_PAGE_EXAMPLE_LIMIT = 100

export class GrammarExampleRepository {
  constructor(private readonly find = findPublished) {}

  /** A grammar topic's own published, active examples in Wörter's order: one query per topic page. */
  async findPublishedByGrammarTopicID(topicID: number): Promise<Example[]> {
    const { docs } = await this.find('examples', {
      depth: 0,
      limit: TOPIC_PAGE_EXAMPLE_LIMIT,
      select: {
        // The read gate sees only what is selected (#43).
        bangla: true,
        review: { banglaReviewed: true },
        english: true,
        germanSentence: true,
        order: true,
        ...sentenceRecordingSelect,
        tokenLinks: true,
      },
      sort: ['order', 'id'],
      where: {
        and: [{ grammarTopic: { equals: topicID } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })

    return docs as Example[]
  }
}
