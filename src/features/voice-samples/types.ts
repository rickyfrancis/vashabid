import type { AudioType } from './audio-type'
import type { VoiceSampleStep } from './steps'

export interface NewVoiceSample {
  /** When the learner agreed: the time of the agreement, not of the sending. */
  agreedAt: Date
  bytes: number
  /** The name of its file; nothing in it says whose it is. */
  file: string
  learner: number
  seconds: number
  sentAt: Date
  step: VoiceSampleStep
  type: AudioType
}

export interface VoiceSample extends NewVoiceSample {
  id: number
}

/** Where the samples are recorded; their sound is in `VoiceSampleFiles`. Deleted ones are found only by `findToRemove`. */
export interface VoiceSamplesPort {
  /** Forgets samples whose files are gone. */
  delete(ids: readonly number[]): Promise<void>
  /** A learner's samples; at most one for each step. */
  findByLearner(learner: number): Promise<VoiceSample[]>
  findById(id: number): Promise<null | VoiceSample>
  /** The files of all samples, deleted ones too. */
  findFiles(): Promise<ReadonlySet<string>>
  /** The samples deleted but whose file is still there, and those sent before this. */
  findToRemove(sentBefore: Date): Promise<VoiceSample[]>
  /** Marks samples as deleted: nobody gets them any more, and their files are to go. */
  markDeleted(ids: readonly number[], at: Date): Promise<void>
  /** Records a sample and marks the learner's earlier one for the step as deleted, in one go. Answers both. */
  replace(sample: NewVoiceSample): Promise<{ replaced: VoiceSample[]; sample: VoiceSample }>
}

/** A sent sample as the page shows it. */
export interface SentSample {
  id: number
  /** When it is deleted at the latest. */
  keptUntil: string
  seconds: number
  sentAt: string
  step: VoiceSampleStep
}

export type SendRefusal = 'empty' | 'invalid' | 'not-agreed' | 'not-audio' | 'too-large' | 'too-long'
export type SendResult = { kind: 'refused'; reason: SendRefusal } | { kind: 'sent'; sample: SentSample }
/** `pending`: nobody gets it any more, but its file could not be removed yet. */
export type DeleteOutcome = 'deleted' | 'missing' | 'pending'
