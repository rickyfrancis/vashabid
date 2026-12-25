import 'server-only'

import type { Where } from 'payload'

import { practicePool } from '@/features/exam/parts'
import type { ExamKey } from '@/features/exams/registry'
import type { HookImage } from '@/features/memory-hooks/types'
import { toHookImage } from '@/features/memory-hooks/view-model'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ListedSpeakingTask } from './order'
import { isSpeakingPart, speakingParts } from './run'

/** Published, not retired, and not in a practice exam: nobody is to have seen one of those before. */
const forPractice = (exam: ExamKey): Where => ({
  and: [
    { exam: { equals: exam } },
    { part: { in: speakingParts } },
    { pool: { equals: practicePool } },
    { _status: { equals: 'published' } },
    { lifecycleStatus: { equals: 'active' } },
  ],
})

/** Which speaking tasks there are. What is in one is read with `ExamService`. */
export class SpeakingTaskRepository {
  constructor(
    private readonly payload = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  async findAll(): Promise<ListedSpeakingTask[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { part: true, topic: true },
      sort: 'id',
      where: forPractice(this.exam),
    })
    return docs.flatMap(({ id, part, topic }) => (isSpeakingPart(part) ? [{ id, part, topic }] : []))
  }

  /** The photo with its size, which the site's image component needs and `ExamService` does not give. */
  async findPhoto(id: number, { inForm = false } = {}): Promise<HookImage | null> {
    const { docs } = await (await this.payload()).find({
      collection: 'exam-tasks',
      depth: 1,
      limit: 1,
      overrideAccess: true,
      select: { photo: true },
      // A mock exam (#151) shows the tasks of its form, which are not for practice.
      where: { and: [{ id: { equals: id } }, inForm ? { and: [{ exam: { equals: this.exam } }, { _status: { equals: 'published' } }] } : forPractice(this.exam)] },
    })
    return toHookImage(docs[0]?.photo)
  }
}
