import type { Batch, CefrMilestone, Word } from '@payload-types'

import { findPublished } from '@/lib/payload'
import { getPayloadClient } from '@/lib/payload/getPayload'

/**
 * Batches in batch order, and a batch's words in rank order. The learning
 * engine reuses this for the batch path and batch progress (#35, #36).
 */
export interface BatchRepositoryPort {
  findAll(): Promise<Batch[]>
  findByNumber(batch: number): Promise<Batch | null>
  /** The batch's published, active words, in rank order. */
  findWordsOfBatch(batch: number): Promise<Word[]>
}

export interface CefrMilestonesRepositoryPort {
  /** Null before the first Wörter import wrote the milestones. */
  find(): Promise<CefrMilestone | null>
}

export class BatchRepository implements BatchRepositoryPort {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly findWords = findPublished,
  ) {}

  async findAll(): Promise<Batch[]> {
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'batches',
      depth: 0,
      // Access applies: the public sees active batches only.
      overrideAccess: false,
      pagination: false,
      sort: 'batch',
      where: { lifecycleStatus: { equals: 'active' } },
    })
    return docs
  }

  async findByNumber(batch: number): Promise<Batch | null> {
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'batches',
      depth: 0,
      limit: 1,
      overrideAccess: false,
      where: {
        and: [{ batch: { equals: batch } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })
    return docs[0] ?? null
  }

  async findWordsOfBatch(batch: number): Promise<Word[]> {
    const { docs } = await this.findWords('words', {
      depth: 0,
      pagination: false,
      sort: ['rank', 'slug'],
      where: {
        and: [{ batch: { equals: batch } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })
    return docs as Word[]
  }
}

export class CefrMilestonesRepository implements CefrMilestonesRepositoryPort {
  constructor(private readonly payload = getPayloadClient) {}

  async find(): Promise<CefrMilestone | null> {
    const payload = await this.payload()
    const global = await payload.findGlobal({
      depth: 0,
      overrideAccess: false,
      slug: 'cefr-milestones',
    })
    // A visitor's read leaves out the import bookkeeping: the milestones tell.
    return global.milestones && global.milestones.length > 0 ? global : null
  }
}
