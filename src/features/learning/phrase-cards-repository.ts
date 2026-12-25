import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { findPublished } from '@/lib/payload'
import type { ExamPhrasesPort, ListedExamPhrase } from './phrase-cards'
import type { ExamCardContentPort } from './review-service'
import type { PhraseCardContent } from './review-view-model'

/** The exam phrases learners are given (#147): published and active, in the order they were first imported in. */
export class PayloadExamPhrases implements ExamPhrasesPort {
  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  async findPhrases(): Promise<ListedExamPhrase[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-phrases',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { purpose: true },
      sort: 'id',
      where: { and: [{ exam: { equals: this.exam } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return docs.map(({ id, purpose }) => ({ id, purpose }))
  }

  async findPhrase(id: number): Promise<ListedExamPhrase | null> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-phrases',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      select: { purpose: true },
      where: { and: [{ exam: { equals: this.exam } }, { id: { equals: id } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return docs[0] ? { id: docs[0].id, purpose: docs[0].purpose } : null
  }
}

/**
 * What phrase and mistake cards show (#147): the exam phrases learners are given, and the published grammar topics, by
 * id. Learners can't read exam phrases through the API, so they are read here as the review shows them.
 */
export class PayloadExamCardContent implements ExamCardContentPort {
  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly find = findPublished,
  ) {}

  async findPhrases(ids: readonly number[]): Promise<PhraseCardContent[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-phrases',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { english: true, example: true, german: true, purpose: true, register: true },
      where: { and: [{ id: { in: [...ids] } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    return docs.map(({ english, example, german, id, purpose, register }) => ({ english, example, german, id, purpose, register }))
  }

  async findTopics(ids: readonly number[]): Promise<{ id: number; name: string; slug: string }[]> {
    const { docs } = await this.find('grammar-topics', { depth: 0, pagination: false, select: { name: true, slug: true }, where: { id: { in: [...ids] } } })
    return (docs as { id: number; name: string; slug: string }[]).map(({ id, name, slug }) => ({ id, name, slug }))
  }
}
