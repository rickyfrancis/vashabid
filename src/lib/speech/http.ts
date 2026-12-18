import { z } from 'zod'

import type { SpeechResult, SpeechToText } from './types'

/** The service takes one recording at a time and queues the rest: 2 minutes of speech take about 40 seconds. */
const PATIENCE_MS = 10 * 60_000

const answer = z.object({
  duration: z.number().nonnegative(),
  language_probability: z.number().min(0).max(1),
  text: z.string(),
  words: z.array(z.object({ end: z.number(), start: z.number(), word: z.string() })),
})

/** Our own speech service (`services/speech`), reachable only from the site. */
export class HttpSpeechToText implements SpeechToText {
  private readonly patienceMs: number
  private readonly url: string

  constructor(url: string, { patienceMs = PATIENCE_MS }: { patienceMs?: number } = {}) {
    this.url = url.replace(/\/+$/, '')
    this.patienceMs = patienceMs
  }

  async transcribe(audio: Uint8Array<ArrayBuffer>): Promise<SpeechResult> {
    let response: Response
    try {
      response = await fetch(`${this.url}/transcribe`, {
        body: audio,
        headers: { 'Content-Type': 'application/octet-stream' },
        method: 'POST',
        signal: AbortSignal.timeout(this.patienceMs),
      })
    } catch (error) {
      return { kind: (error as Error).name === 'TimeoutError' ? 'failed' : 'not-available' }
    }
    if (response.status === 503) return { kind: 'not-available' }
    if (response.status === 415) return { kind: 'not-audio' }
    if (response.status === 422) return { kind: 'too-long' }
    const parsed = answer.safeParse(response.ok ? await response.json().catch(() => null) : null)
    if (!parsed.success) return { kind: 'failed' }
    const { duration, language_probability: languageProbability, text, words } = parsed.data
    return {
      heard: { languageProbability, seconds: duration, text: text.trim(), words: words.map(({ end, start, word }) => ({ end, start, word: word.trim() })) },
      kind: 'heard',
    }
  }
}
