import type { Heard, SpeechResult, SpeechToText } from './types'

/** What the fake hears in every recording: a short answer, said at a learner's pace, with one long pause. */
export function fakeHeard(text = 'Ich heiße Ada und wohne seit drei Jahren in Kassel. Ich arbeite als Köchin in einem Restaurant.'): Heard {
  let at = 0.3
  const words = text.split(' ').map((word, index) => {
    // A long pause after the first sentence.
    if (index > 0 && text.split(' ')[index - 1].endsWith('.')) at += 2.5
    const spoken = { end: Math.round((at + 0.4) * 100) / 100, start: Math.round(at * 100) / 100, word }
    at += 0.5
    return spoken
  })
  return { languageProbability: 0.97, seconds: Math.ceil(at + 0.5), text, words }
}

/**
 * Stands in for the speech service in tests and while developing (`SPEECH_URL=fake`): no model, made-up text. The
 * settings refuse it in production.
 */
export class FakeSpeechToText implements SpeechToText {
  /** What it was sent, for tests. */
  readonly received: Uint8Array<ArrayBuffer>[] = []
  /** What the next recordings give. */
  next: SpeechResult = { heard: fakeHeard(), kind: 'heard' }

  async transcribe(audio: Uint8Array<ArrayBuffer>): Promise<SpeechResult> {
    this.received.push(audio)
    return this.next
  }
}
