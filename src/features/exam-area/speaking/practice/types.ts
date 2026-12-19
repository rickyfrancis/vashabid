import type { ExamTopic } from '@/features/exam/parts'
import type { HookImage } from '@/features/memory-hooks/types'
import type { SubmissionState } from '../../writing/states'
import type { DifferentWord } from './difference'
import type { BetterSentence, SpeakingGrade } from './grade'
import type { SpeakingMeasures } from './measures'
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

/** What the learner gets once the transcripts are confirmed: with AI a grade too. */
/** A better sentence of the grade, and what the learner said when they said it again. */
export interface SaidAgainView extends BetterSentence {
  difference: DifferentWord[]
  failure: null | string
  /** The recording of it, once there is one. */
  recording: null | number
  /** What the speech service heard; null until it has. */
  said: null | string
  transcription: null | TranscriptionState
}

export interface FeedbackView {
  again: SaidAgainView[]
  /** What the learner should have said something about: the words on the sheet of Teil 1. Teil 2 has a list of the page's. */
  checklist: string[]
  grade: null | SpeakingGrade
  measures: SpeakingMeasures
  steps: { model: string[]; question: string; stage: SpeakingStage; text: string }[]
}

export interface AnswerView {
  /** Once the learner has asked for feedback. */
  feedback: FeedbackView | null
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
  /** `steps`: with what one could answer, for the practice without a speech service (#170); none in a mock exam. */
  task: { id: number; part: RecordedPart; photo: HookImage | null; points: string[]; steps: { model: string[]; question: string; stage: SpeakingStage }[]; title: string; topic: ExamTopic }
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

/** `once`: in a mock exam a question is answered once (#151). */
export type RecordRefusal = 'closed' | 'confirmed' | 'once' | 'empty' | 'invalid' | 'not-audio' | 'too-large' | 'too-long' | 'unavailable'
export type RecordResult = { id: number; kind: 'recorded' } | { kind: 'refused'; reason: RecordRefusal }

/** `closed`: there is no such transcript to correct (any more). `not-taken`: the server can't store this, however often it is sent. */
export type CorrectResult = { kind: 'closed' | 'not-taken' | 'saved' } | { kind: 'other-copy'; revision: null | string; text: string }

/** `not-ready`: a step has no confirmed transcript yet. `closed`: there is no such answer to hand in. */
export type HandInResult = { kind: 'closed' | 'handed-in' | 'not-ready' }

/** Whether the learner can have answers graded; `ask`: once they agree that the text goes to the provider. */
export type GradingOffer = { kind: 'agreed' | 'ask'; provider: string } | { kind: 'unavailable' }

/** What the page of a speaking task asks for (`requests.ts`). Each names the account the page was made for. */
/** `mock`: the mock exam whose task it is (#151); without, practice. */
export type SpeakingRequest = { account: number } & (
  | { answer: number; mock?: number; task: number; what: 'grade-again' | 'hand-in' }
  | { mock?: number; recording: number; task: number; what: 'transcribe-again' }
  | { sent: { base: null | string; recording: number; revision: string; text: string }; what: 'correct' }
  | { mock?: number; task: number; what: 'begin' | 'read' }
)
