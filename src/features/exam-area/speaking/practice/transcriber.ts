import type { Payload } from 'payload'

import { getPayloadClient } from '@/lib/payload/getPayload'
import { speech as sharedSpeech, type SpeechToText } from '@/lib/speech'

/** Transcribes the recordings that wait (#149), outside of any page request. */
export class TranscriptionRunner {
  constructor(private readonly options: { payload?: () => Promise<Payload>; speech: () => null | SpeechToText }) {}

  async work(): Promise<void> {}
}

export const transcriptionRunner = () => new TranscriptionRunner({ payload: getPayloadClient, speech: sharedSpeech })
