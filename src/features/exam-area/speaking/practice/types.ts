import type { ExamTopic } from '@/features/exam/parts'
import type { HookImage } from '@/features/memory-hooks/types'
import type { SubmissionState } from '../../writing/states'
import type { SpeakingStage } from '../run'
import type { RecordingKind, TranscriptionState } from './states'
import type { RecordedPart } from './steps'

/** One recording, for its speaker. */
export interface RecordingView {
  /** Whether the learner has confirmed the transcript: then only that text counts, and the sound is gone. */
  confirmed: boolean
  failure: null | string
  /** What the speech service wrote; null until it has. */
  heardText: null | string
  id: number
  /** Whether the sound is still there to play. */
  hasSound: boolean
  revision: null | string
  seconds: number
  /** When the sound is deleted at the latest. */
  soundUntil: string
  /** What the learner corrected it to; what the speech service wrote until they have. */
  text: null | string
  transcription: TranscriptionState
}

export interface StepView {
  index: number
  question: string
  recording: null | RecordingView
  stage: SpeakingStage
}

export interface AnswerView {
  failure: null | string
  id: number
  state: SubmissionState
  /** How many steps the task has; `steps` holds those the learner has reached. */
  stepCount: number
  steps: StepView[]
}

/** A task of *Sprechen* Teil 1 or 2 and the learner's latest answer to it. */
export interface PracticeView {
  answer: AnswerView | null
  /** Whether there is a speech service: without one nothing can be recorded here. */
  canTranscribe: boolean
  task: { id: number; part: RecordedPart; photo: HookImage | null; points: string[]; title: string; topic: ExamTopic }
}

/** A recording on its way from the browser. `take` is the page's name for it: the same recording sent again keeps it. */
export interface SentRecording {
  answer: unknown
  bytes: Buffer
  index: unknown
  kind: RecordingKind
  seconds: unknown
  take: unknown
}

export type RecordRefusal = 'closed' | 'confirmed' | 'empty' | 'invalid' | 'not-audio' | 'too-large' | 'too-long' | 'unavailable'
export type RecordResult = { id: number; kind: 'recorded' } | { kind: 'refused'; reason: RecordRefusal }

/** `closed`: there is no such transcript to correct (any more). `not-taken`: the server can't store this, however often it is sent. */
export type CorrectResult = { kind: 'closed' | 'not-taken' | 'saved' } | { kind: 'other-copy'; revision: null | string; text: string }
