import type { z } from 'zod'

/** What a feature asks the AI for. The provider decides which of its models answers. */
export const purposes = ['grading', 'handwriting', 'explanation', 'conversation'] as const
export type Purpose = (typeof purposes)[number]

/** One piece of what the AI works on: a named text, such as the task or the learner's answer, or a picture. */
export type AiData = { name: string; text: string } | AiImage

export interface AiImage {
  image: Uint8Array
  type: 'image/gif' | 'image/jpeg' | 'image/png' | 'image/webp'
}

/** The account on whose behalf a request is made: the signed-in one, taken from the session. */
export interface AiAccount {
  id: number | string
}

export interface AiRequest {
  account: AiAccount
  /** What the AI works on. Everything from a learner belongs here, never in the instructions. */
  data: AiData[]
  /** Vashabid's own words, the same for every request of a feature: providers charge less for a beginning they know. */
  instructions: string
  purpose: Purpose
}

export interface StructuredRequest<T> extends AiRequest {
  schema: z.ZodType<T>
}

export interface ConversationTurn {
  from: 'ai' | 'learner'
  text: string
}

export interface ConversationRequest extends AiRequest {
  /** So far, the oldest first; the last one is the learner's. None: the AI opens the conversation. */
  turns: ConversationTurn[]
}

/** Why there is no answer, for a feature to explain to the learner. */
export const aiFailures = [
  /** No provider is set up here, or it doesn't accept the key. */
  'not-available',
  /** This account may not use AI. */
  'not-allowed',
  /** The account has not agreed that its data goes to this provider, or no longer does. */
  'no-consent',
  /** The account has used up its day. */
  'account-limit',
  /** The whole site has used up its month. */
  'site-limit',
  /** The provider declined to answer this. */
  'refused',
  /** The answer was longer than allowed. */
  'cut-off',
  /** The answer did not have the form that was asked for, twice. */
  'invalid-answer',
  /** No answer in time. */
  'timeout',
  /** The provider has too much to do; trying again later helps. */
  'busy',
  /** Anything else. */
  'failed',
] as const
export type AiFailure = (typeof aiFailures)[number]

export type AiResult<T> = { kind: 'answered'; value: T } | { kind: AiFailure }
