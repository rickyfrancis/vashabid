import 'server-only'

import { FakeSpeechToText } from './fake'
import { HttpSpeechToText } from './http'
import { parseSpeechSettings } from './settings'
import type { SpeechToText } from './types'

export type { Heard, HeardWord, SpeechFailure, SpeechResult, SpeechToText } from './types'

let shared: null | SpeechToText | undefined

/** Speech to text as this installation has set it up; null where there is none. Read when it is first asked for. */
export function speech(): null | SpeechToText {
  if (shared === undefined) {
    const settings = parseSpeechSettings()
    shared = settings === null ? null : settings.kind === 'fake' ? new FakeSpeechToText() : new HttpSpeechToText(settings.url)
  }
  return shared
}
