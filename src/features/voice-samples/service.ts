import { audioTypeOf, type AudioType } from './audio-type'
import type { VoiceSampleFiles } from './files'
import { MAX_SAMPLE_BYTES, MAX_SAMPLE_SECONDS, SAMPLE_DAYS, SECONDS_OF_GRACE, voiceSampleSteps, type VoiceSampleStep } from './steps'
import type { DeleteOutcome, SendRefusal, SendResult, SentSample, VoiceSample, VoiceSamplesPort } from './types'

const HOUR = 60 * 60 * 1000
const KEPT_MS = SAMPLE_DAYS * 24 * HOUR

interface Recording {
  agreed: boolean
  /** When, as the browser says; null when it knows only of an agreement on an earlier visit, or with a sample sent before. */
  agreedAt: null | string
  bytes: Buffer
  /** As the browser measured it. */
  seconds: number
  step: string
}

const isStep = (step: string): step is VoiceSampleStep => (voiceSampleSteps as readonly string[]).includes(step)

/**
 * What the browser says when it can be true: within the last day. The server's time when its clock is wrong. Null when
 * it names no time: then nobody agreed.
 */
function timeOfAgreement(said: null | string, now: Date): Date | null {
  const time = Date.parse(said ?? '')
  if (Number.isNaN(time)) return null
  return time <= now.getTime() && time >= now.getTime() - 24 * HOUR ? new Date(time) : now
}

/** Voice samples (#133): a learner's recordings, kept for 30 days to test speech recognition with. */
export class VoiceSampleService {
  constructor(
    private readonly samples: VoiceSamplesPort,
    private readonly files: VoiceSampleFiles,
    private readonly now = () => new Date(),
  ) {}

  /** The learner's sent samples, in the order of the steps. */
  async list(learner: number): Promise<SentSample[]> {
    return (await this.current(learner)).map(shown).sort((a, b) => voiceSampleSteps.indexOf(a.step) - voiceSampleSteps.indexOf(b.step))
  }

  /** Keeps a recording, in place of the one the learner sent for this step before. */
  async send(learner: number, { agreed, agreedAt: saidAt, bytes, seconds, step }: Recording): Promise<SendResult> {
    const refused = (reason: SendRefusal): SendResult => ({ kind: 'refused', reason })
    if (!agreed) return refused('not-agreed')
    if (!isStep(step) || !Number.isFinite(seconds) || seconds < 0) return refused('invalid')
    if (bytes.length === 0) return refused('empty')
    if (bytes.length > MAX_SAMPLE_BYTES) return refused('too-large')
    if (seconds > MAX_SAMPLE_SECONDS + SECONDS_OF_GRACE) return refused('too-long')
    const type = audioTypeOf(bytes)
    if (!type) return refused('not-audio')

    const sentAt = this.now()
    // The agreement stands while there are samples, with the date of the first. Deleting the last one withdrew it.
    const agreements = (await this.current(learner)).map(({ agreedAt }) => agreedAt.getTime())
    const agreedAt = agreements.length > 0 ? new Date(Math.min(...agreements)) : timeOfAgreement(saidAt, sentAt)
    if (!agreedAt) return refused('not-agreed')
    const file = await this.files.write(bytes, type)
    let result: Awaited<ReturnType<VoiceSamplesPort['replace']>>
    try {
      result = await this.samples.replace({
        agreedAt,
        bytes: bytes.length,
        file,
        learner,
        seconds: Math.round(seconds),
        sentAt,
        step,
        type,
      })
    } catch (error) {
      await this.files.remove(file)
      throw error
    }
    await this.removeMarked(result.replaced)
    return { kind: 'sent', sample: shown(result.sample) }
  }

  /** The sound of a sample, for the learner it is from and for admins; null for everybody else. */
  async listen(listener: { admin: boolean; id: number }, id: number): Promise<{ bytes: Buffer; step: VoiceSampleStep; type: AudioType } | null> {
    const sample = await this.samples.findById(id)
    if (!sample || !this.isKept(sample) || (sample.learner !== listener.id && !listener.admin)) return null
    const bytes = await this.files.read(sample.file)
    return bytes && { bytes, step: sample.step, type: sample.type }
  }

  async delete(learner: number, id: number): Promise<DeleteOutcome> {
    const sample = await this.samples.findById(id)
    if (!sample || sample.learner !== learner) return 'missing'
    return (await this.remove([sample])) ? 'deleted' : 'pending'
  }

  /**
   * Removes what is due: samples past their 30 days, deleted ones whose file could not be removed, and files that no
   * sample has. The server runs it when it starts and every hour.
   */
  async cleanUp(): Promise<void> {
    const now = this.now().getTime()
    await this.remove(await this.samples.findToRemove(new Date(now - KEPT_MS)))

    // The files first: a sample recorded in between has its name in the second list. A file an hour old is not one being sent.
    const old = await this.files.namesBefore(new Date(now - HOUR))
    if (old.length === 0) return
    const known = await this.samples.findFiles()
    for (const name of old) if (!known.has(name)) await this.files.remove(name)
  }

  private async current(learner: number): Promise<VoiceSample[]> {
    return (await this.samples.findByLearner(learner)).filter((sample) => this.isKept(sample))
  }

  private isKept({ sentAt }: VoiceSample): boolean {
    return sentAt.getTime() + KEPT_MS >= this.now().getTime()
  }

  /** Deletes samples; false when a file is still there. Their rows say so from the start, whatever happens on the way. */
  private async remove(samples: readonly VoiceSample[]): Promise<boolean> {
    if (samples.length === 0) return true
    await this.samples.markDeleted(samples.map(({ id }) => id), this.now())
    return this.removeMarked(samples)
  }

  private async removeMarked(samples: readonly VoiceSample[]): Promise<boolean> {
    const gone: number[] = []
    for (const { file, id } of samples) if (await this.files.remove(file)) gone.push(id)
    if (gone.length > 0) await this.samples.delete(gone)
    return gone.length === samples.length
  }
}

const shown = ({ id, seconds, sentAt, step }: VoiceSample): SentSample => ({
  id,
  keptUntil: new Date(sentAt.getTime() + KEPT_MS).toISOString(),
  seconds,
  sentAt: sentAt.toISOString(),
  step,
})
