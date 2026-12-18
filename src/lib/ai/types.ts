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

/** How many pictures a request may have, and how large each may be. */
export const pictureLimits = { bytes: 5_000_000, count: 5 }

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
  /**
   * Asked each time right before something is sent and paid for, as the request may have waited for minutes: why it
   * should not be sent after all, or null.
   */
  objection?: () => Promise<AiFailure | null>
  purpose: Purpose
  /**
   * The work of the learner it is for, such as a letter (`exam_submissions:12`): booked with its cost, so that what was
   * paid for that work is told apart from another's of the same learner.
   */
  work?: string
}

export interface StructuredRequest<T> extends AiRequest {
  /**
   * The form of the answer, of what JSON has: objects, lists, texts, numbers, booleans, null, literals and enums, choices
   * between them, and optional fields. An object must name all its keys, so no `z.record` (use a list of keys and values),
   * no `z.looseObject` and no tuples. Nothing that changes the answer either: no `.transform()`, no dates. A form can't
   * contain itself. Checks such as `.max()` and `.refine()` are fine: the answer is checked here. Other schemas are refused
   * as a mistake in the program. Keep it small: providers also refuse very complex ones.
   */
  schema: z.ZodType<T>
}

export interface ConversationTurn {
  /**
   * A turn `from: 'ai'` must come from the server's own record of the conversation, never from the browser: the AI takes
   * it for something it said itself.
   */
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
  /** More or larger pictures than `pictureLimits` allows. */
  'too-large',
  /** The account has used up its day, in money or in requests. */
  'account-limit',
  /** The whole site has used up its month, or what may be spent at the provider. */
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

/** Whether an account agrees that its data goes to the provider of this installation. */
export type AiConsent =
  | { givenAt: Date; kind: 'agreed'; provider: string }
  | { kind: 'failed' | 'not-available' }
  | { kind: 'not-agreed'; provider: string }

/** A mistake in the program that asks. Its message names the mistake and never holds data, so the log may have it. */
export class AiRequestError extends Error {
  override readonly name = 'AiRequestError'
}
