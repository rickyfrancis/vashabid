import type { ReadingSentence } from '@payload-types'

import { sentenceRecordingSelect } from '@/features/recordings/sentence-recording'
import { findPublished } from '@/lib/payload'

/** A batch's reading sentences, as the reading page reads them. */
export interface ReadingSentenceRepositoryPort {
  /** The batch's published, active reading sentences, in Wörter's order. */
  findPublishedByBatch(batch: number): Promise<ReadingSentence[]>
}

export class ReadingSentenceRepository implements ReadingSentenceRepositoryPort {
  constructor(private readonly find = findPublished) {}

  /** One query on the batch and order index (Wörter has 100 per batch). */
  async findPublishedByBatch(batch: number): Promise<ReadingSentence[]> {
    const { docs } = await this.find('reading-pool', {
      depth: 0,
      pagination: false,
      select: {
        // The read gate sees only what is selected (#43).
        bangla: true,
        review: { banglaReviewed: true },
        batch: true,
        english: true,
        germanSentence: true,
        kind: true,
        order: true,
        ...sentenceRecordingSelect,
        scores: true,
        tokenLinks: true,
      },
      sort: ['order', 'id'],
      where: { and: [{ batch: { equals: batch } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return docs as ReadingSentence[]
  }
}
