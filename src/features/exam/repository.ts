import 'server-only'

import type { ExamForm, ExamTask } from '@payload-types'
import type { Payload, Where } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { getPayloadClient } from '@/lib/payload/getPayload'

/** The fields the normal reader asks the database for: no right answers, explanations, transcript or title. */
const withoutAnswers = {
  example: { answer: true },
  items: { options: { text: true }, prompt: true, type: true },
  level: true,
  part: true,
  photo: true,
  points: true,
  pool: true,
  situation: true,
  statements: true,
  texts: true,
  topic: true,
} as const

/** A stored task as the normal reader gets it. */
export type ExamTaskWithoutAnswers = Pick<
  ExamTask,
  'id' | 'level' | 'part' | 'photo' | 'points' | 'pool' | 'situation' | 'statements' | 'texts' | 'topic'
> & {
  example?: { answer?: NonNullable<ExamTask['example']>['answer'] }
  items?: Pick<NonNullable<ExamTask['items']>[number], 'options' | 'prompt' | 'type'>[] | null
}

const published: Where = { _status: { equals: 'published' } }
/** What learners may be given: published and not retired. */
const given: Where = { and: [published, { lifecycleStatus: { equals: 'active' } }] }

/**
 * Reads the content of one exam (#214) for the site. The API refuses learners
 * (`collections/ExamTasks.ts`), so these reads go past access control, and
 * each says itself what it leaves out.
 */
export class ExamRepository {
  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  private get own(): Where {
    return { exam: { equals: this.exam } }
  }

  async findTasks(ids: readonly number[]): Promise<ExamTaskWithoutAnswers[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 1,
      overrideAccess: true,
      pagination: false,
      select: withoutAnswers,
      where: { and: [this.own, { id: { in: [...ids] } }, given] },
    })
    return docs
  }

  /**
   * The stored task with its right answers, explanations and transcript. `retired`: also when it is given to nobody new
   * any more, for somebody who has begun it.
   */
  async findTaskWithAnswers(id: number, { retired = false } = {}): Promise<ExamTask | null> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 1,
      limit: 1,
      overrideAccess: true,
      where: { and: [this.own, { id: { equals: id } }, retired ? published : given] },
    })
    return docs[0] ?? null
  }

  /** Several tasks with their right answers; `retired`: also those given to nobody new any more. */
  async findTasksWithAnswers(ids: readonly number[], { retired = false } = {}): Promise<ExamTask[]> {
    if (ids.length === 0) return []
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 1,
      overrideAccess: true,
      pagination: false,
      where: { and: [this.own, { id: { in: [...ids] } }, retired ? published : given] },
    })
    return docs
  }

  /** Every form learners may be given, by number. */
  async findForms(): Promise<Pick<ExamForm, 'id' | 'number' | 'title'>[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-forms',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { number: true, title: true },
      sort: ['number', 'id'],
      where: { and: [this.own, given] },
    })
    return docs
  }

  /** Forms by their ids, given or not: what learners' past attempts were of (#151). */
  async findFormsByIds(ids: readonly number[]): Promise<Pick<ExamForm, 'id' | 'number' | 'title'>[]> {
    if (ids.length === 0) return []
    const { docs } = await (await this.payload()).find({
      collection: 'exam-forms',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { number: true, title: true },
      where: { and: [this.own, { id: { in: [...ids] } }] },
    })
    return docs
  }

  async findForm(number: number): Promise<ExamForm | null> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-forms',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      sort: 'id',
      where: { and: [this.own, { number: { equals: number } }, given] },
    })
    return docs[0] ?? null
  }
}
