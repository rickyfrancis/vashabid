import type { NewVoiceSample, VoiceSample, VoiceSamplesPort } from '../types'

/** Voice samples in memory, for tests. */
export class InMemoryVoiceSamples implements VoiceSamplesPort {
  rows: (VoiceSample & { deletedAt: Date | null })[] = []
  private next = 1

  private get current() {
    return this.rows.filter(({ deletedAt }) => !deletedAt)
  }

  async delete(ids: readonly number[]) {
    this.rows = this.rows.filter(({ id }) => !ids.includes(id))
  }

  async findById(id: number) {
    return this.current.find((row) => row.id === id) ?? null
  }

  async findByLearner(learner: number) {
    return this.current.filter((row) => row.learner === learner)
  }

  async findFiles() {
    return new Set(this.rows.map(({ file }) => file))
  }

  async findToRemove(sentBefore: Date) {
    return this.rows.filter(({ deletedAt, sentAt }) => deletedAt || sentAt < sentBefore)
  }

  async markDeleted(ids: readonly number[], at: Date) {
    for (const row of this.rows) if (ids.includes(row.id)) row.deletedAt ??= at
  }

  async replace(sample: NewVoiceSample) {
    const replaced = this.current.filter(({ learner, step }) => learner === sample.learner && step === sample.step)
    await this.markDeleted(replaced.map(({ id }) => id), sample.sentAt)
    const row = { ...sample, deletedAt: null, id: this.next++ }
    this.rows.push(row)
    return { replaced, sample: row }
  }
}
