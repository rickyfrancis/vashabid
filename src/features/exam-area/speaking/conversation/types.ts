import type { ExamTopic } from '@/features/exam/parts'
import type { SubmissionState } from '../../writing/states'
import type { SpeakingGrade } from '../practice/grade'
import type { RecordingView, SaidAgainView } from '../practice/types'
import type { ConversationEnding, TurnSpeaker, TurnState } from './states'

/** One turn of a conversation, for its learner. */
export interface TurnView {
  /** A partner's turn that failed, which the learner may still ask for again. */
  canAskAgain: boolean
  failure: null | string
  index: number
  speaker: TurnSpeaker
  /** The learner said it: the text is the confirmed transcript. */
  spoken: boolean
  state: TurnState
  /** Null while the partner's turn is on its way, or when it failed. */
  text: null | string
}

/** A phrase for a purpose of the conversation; `card` when it is an exam phrase that learners get as a phrase card. */
export interface UsefulPhrase {
  card: boolean
  english: string
  german: string
}

export const conversationPurposes = ['suggest', 'agree', 'disagree', 'ask-back'] as const
export type ConversationPurpose = (typeof conversationPurposes)[number]

export interface ConversationFeedback {
  again: SaidAgainView[]
  grade: null | SpeakingGrade
  phrases: { phrases: UsefulPhrase[]; purpose: ConversationPurpose }[]
}

export interface ConversationState {
  ending: ConversationEnding | null
  failure: null | string
  /** Once the learner has asked for feedback. */
  feedback: ConversationFeedback | null
  id: number
  /** How many more turns the partner has. */
  partnerTurnsLeft: number
  /** The learner's next turn, said and not sent yet. */
  recording: null | RecordingView
  /** Of the about 6 minutes, from the first turn; null before it. */
  secondsLeft: null | number
  state: SubmissionState
  turns: TurnView[]
}

/**
 * Whether the learner can have the AI partner. `unavailable` says whose it is: the account has no AI (`account`), or the
 * site has none right now (`now`).
 */
export type PartnerOffer = { kind: 'agreed' | 'ask'; provider: string } | { kind: 'unavailable'; reason: 'account' | 'now' }

/** A task of *Sprechen* Teil 3 and the learner's latest conversation about it with the AI partner. */
export interface ConversationView {
  /** Whether there is a speech service: without one the learner can only type. */
  canTranscribe: boolean
  conversation: ConversationState | null
  /** Whether the partner can be had at all: with AI and consent. */
  offer: PartnerOffer
  task: { examiner: string[]; id: number; points: string[]; situation: null | string; title: string; topic: ExamTopic }
}

/** `closed`: no such conversation to speak in (any more). `other-copy`: it is not this turn's place; the page reads it anew. */
export type SendResult = { kind: 'closed' | 'not-taken' | 'other-copy' | 'sent' }

/** `per-day`: the account has begun `CONVERSATIONS_PER_DAY` today. `unavailable`: no AI or no consent. */
export type BeginResult = { kind: 'begun' } | { kind: 'refused'; reason: 'per-day' | 'unavailable' }

/** What the page of a conversation asks for (`requests.ts`). Each names the account the page was made for. */
export type ConversationRequest = { account: number } & (
  | { answer: number; index: number; recording?: unknown; take: string; task: number; text: string; what: 'send' }
  | { answer: number; index: number; task: number; what: 'ask-again' }
  | { answer: number; task: number; what: 'end' | 'grade-again' | 'hand-in' }
  | { opener: 'learner' | 'partner'; task: number; what: 'begin' }
  | { task: number; what: 'read' }
)
