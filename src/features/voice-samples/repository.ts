import { commitTransaction, createLocalReq, initTransaction, killTransaction, type Where } from 'payload'

import type { VoiceSample as VoiceSampleDocument } from '@payload-types'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { lockUser } from '@/lib/payload/deleted-users'
import type { NewVoiceSample, VoiceSample, VoiceSamplesPort } from './types'

const toSample = ({ agreedAt, bytes, file, id, learner, seconds, sentAt, step, type }: VoiceSampleDocument): VoiceSample => ({
  agreedAt: new Date(agreedAt),
  bytes,
  // Only admins may read the field over the API, so its type is optional.
  file: file!,
  id,
  learner: typeof learner === 'object' ? learner.id : learner,
  seconds,
  sentAt: new Date(sentAt),
  step,
  type,
})

const isCurrent: Where = { deletedAt: { exists: false } }

/** Voice samples in Payload. Nobody may write them through the API; the service checks whose they are. */
export class PayloadVoiceSamples implements VoiceSamplesPort {
  constructor(private readonly payload = getPayloadClient) {}

  private async find(where: Where): Promise<VoiceSample[]> {
    const payload = await this.payload()
    const { docs } = await payload.find({ collection: 'voice-samples', depth: 0, overrideAccess: true, pagination: false, where })
    return docs.map(toSample)
  }

  async findByLearner(learner: number): Promise<VoiceSample[]> {
    return this.find({ and: [{ learner: { equals: learner } }, isCurrent] })
  }

  async findById(id: number): Promise<null | VoiceSample> {
    return (await this.find({ and: [{ id: { equals: id } }, isCurrent] }))[0] ?? null
  }

  async findFiles(): Promise<ReadonlySet<string>> {
    return new Set((await this.find({})).map(({ file }) => file))
  }

  async findToRemove(sentBefore: Date): Promise<VoiceSample[]> {
    return this.find({ or: [{ deletedAt: { exists: true } }, { sentAt: { less_than: sentBefore.toISOString() } }] })
  }

  async markDeleted(ids: readonly number[], at: Date): Promise<void> {
    const payload = await this.payload()
    await payload.db.updateMany({
      collection: 'voice-samples',
      data: { deletedAt: at.toISOString() },
      where: { and: [{ id: { in: [...ids] } }, isCurrent] },
    })
  }

  async delete(ids: readonly number[]): Promise<void> {
    const payload = await this.payload()
    await payload.db.deleteMany({ collection: 'voice-samples', where: { id: { in: [...ids] } } })
  }

  /** The account is locked first: two samples sent at once take turns, and none is added to an account being deleted. */
  async replace(sample: NewVoiceSample): Promise<{ replaced: VoiceSample[]; sample: VoiceSample }> {
    const payload = await this.payload()
    const req = await createLocalReq({}, payload)
    await initTransaction(req)
    try {
      if (!(await lockUser(req, sample.learner, 'update'))) throw new Error('The account is gone')
      const before: Where = { and: [{ learner: { equals: sample.learner } }, { step: { equals: sample.step } }, isCurrent] }
      const { docs } = await payload.find({ collection: 'voice-samples', depth: 0, overrideAccess: true, pagination: false, req, where: before })
      await payload.db.updateMany({ collection: 'voice-samples', data: { deletedAt: sample.sentAt.toISOString() }, req, where: before })
      const created = await payload.create({
        collection: 'voice-samples',
        data: { ...sample, agreedAt: sample.agreedAt.toISOString(), sentAt: sample.sentAt.toISOString() },
        depth: 0,
        overrideAccess: true,
        req,
      })
      await commitTransaction(req)
      return { replaced: docs.map(toSample), sample: toSample(created) }
    } catch (error) {
      await killTransaction(req)
      throw error
    }
  }
}
