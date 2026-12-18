/** A word as the speech service heard it, with its time in the recording, in seconds. */
export interface HeardWord {
  end: number
  start: number
  word: string
}

/** What the speech service heard in one recording. */
export interface Heard {
  /** How sure it is that the recording is German, from 0 to 1. */
  languageProbability: number
  /** The length of the recording. */
  seconds: number
  text: string
  words: HeardWord[]
}

/**
 * `not-available`: no service is set up, it is still loading its model, or it does not answer; trying again later helps.
 * `not-audio`: the service could not read the sound. `too-long`: longer than the service hears (about 2 minutes), by its
 * header or its sound. `failed`: anything else.
 */
export type SpeechFailure = 'failed' | 'not-audio' | 'not-available' | 'too-long'

export type SpeechResult = { heard: Heard; kind: 'heard' } | { kind: SpeechFailure }

/**
 * Speech to text, for features: our own service on our own server (ADR 0010), or a fake one in tests. Never throws. A
 * recording can take a minute and more, and the service takes one at a time: never inside a page request.
 */
export interface SpeechToText {
  transcribe(audio: Uint8Array<ArrayBuffer>): Promise<SpeechResult>
}
