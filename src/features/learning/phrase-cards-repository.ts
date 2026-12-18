import type { Payload } from 'payload'

import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ExamPhrasesPort, ListedExamPhrase } from './phrase-cards'

/** The exam phrases learners are given (#147): published and active, in the order they were first imported in. */
export class PayloadExamPhrases implements ExamPhrasesPort {
  constructor(private readonly payload: () => Promise<Payload> = getPayloadClient) {}

  async findPhrases(): Promise<ListedExamPhrase[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-phrases',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { purpose: true },
      sort: 'id',
      where: { and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return docs.map(({ id, purpose }) => ({ id, purpose }))
  }
}
