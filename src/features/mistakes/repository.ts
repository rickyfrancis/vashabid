import type { GrammarMistake, LearnerError } from '@payload-types'
import type { Where } from 'payload'

import { findPublished } from '@/lib/payload'

export interface MistakeRepositoryPort {
  /** The id of the published, active grammar topic with this slug. */
  findTopicBySlug(slug: string): Promise<null | number>
  /** The published, active learner errors with a learner sentence labelled with the topic. */
  findTopicLearnerErrors(topicID: number): Promise<LearnerError[]>
  /** The topic's published, active, learner-relevant mistakes, in Wörter's order. */
  findTopicMistakes(topicID: number): Promise<GrammarMistake[]>
  /** The published, active word with this slug. */
  findWordBySlug(slug: string): Promise<null | { headword: string; id: number }>
  /** The published, active mistakes in which the word is a right or a confused word, in Wörter's order. */
  findWordMistakes(wordID: number): Promise<GrammarMistake[]>
}

const active: Where = { lifecycleStatus: { equals: 'active' } }

/** What a mistake card reads. */
const mistakeFields = {
  correct: true,
  correction: true,
  englishMessage: true,
  learnerRelevant: true,
  words: true,
  wrong: true,
} as const

export class MistakeRepository implements MistakeRepositoryPort {
  constructor(private readonly find = findPublished) {}

  async findTopicBySlug(slug: string): Promise<null | number> {
    const { docs } = await this.find('grammar-topics', {
      depth: 0,
      limit: 1,
      select: { slug: true },
      where: { and: [{ slug: { equals: slug } }, active] },
    })
    return (docs[0] as undefined | { id: number })?.id ?? null
  }

  async findTopicLearnerErrors(topicID: number): Promise<LearnerError[]> {
    const { docs } = await this.find('learner-errors', {
      depth: 0,
      pagination: false,
      select: { description: true, errorType: true, examples: true, levels: true },
      sort: 'errorType',
      where: { and: [{ 'examples.topic': { equals: topicID } }, active] },
    })
    return docs as LearnerError[]
  }

  async findTopicMistakes(topicID: number): Promise<GrammarMistake[]> {
    const { docs } = await this.find('grammar-mistakes', {
      depth: 0,
      pagination: false,
      select: mistakeFields,
      // Created in Wörter's order by the first import.
      sort: 'id',
      where: { and: [{ topic: { equals: topicID } }, { learnerRelevant: { equals: true } }, active] },
    })
    return docs as GrammarMistake[]
  }

  async findWordBySlug(slug: string): Promise<null | { headword: string; id: number }> {
    const { docs } = await this.find('words', {
      depth: 0,
      limit: 1,
      select: { headword: true },
      where: { and: [{ slug: { equals: slug } }, active] },
    })
    return (docs[0] as undefined | { headword: string; id: number }) ?? null
  }

  async findWordMistakes(wordID: number): Promise<GrammarMistake[]> {
    const { docs } = await this.find('grammar-mistakes', {
      depth: 0,
      pagination: false,
      select: mistakeFields,
      sort: 'id',
      where: {
        and: [{ or: [{ 'words.right': { in: [wordID] } }, { 'words.confused': { in: [wordID] } }] }, active],
      },
    })
    return docs as GrammarMistake[]
  }
}
