/** How the site reaches speech to text; null: it has none, and the pages say so. */
export type SpeechSettings = { kind: 'fake' } | { kind: 'http'; url: string } | null

type Env = Record<string, string | undefined>

/**
 * `SPEECH_URL`: the address of our own speech service (`services/speech`), `fake` while developing, or nothing. A value
 * that can't be right is refused at start, without repeating it.
 */
export function parseSpeechSettings(env: Env = process.env): SpeechSettings {
  const value = env.SPEECH_URL?.trim() ?? ''
  if (value === '') return null
  if (value === 'fake') {
    if (env.NODE_ENV === 'production') throw invalid('the address of the speech service, or nothing: the fake makes up its text and never runs in production')
    return { kind: 'fake' }
  }
  const url = URL.canParse(value) ? new URL(value) : null
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw invalid('the address of the speech service, such as http://speech:8000, or nothing')
  }
  return { kind: 'http', url: value }
}

const invalid = (expected: string) => new Error(`SPEECH_URL is not valid. Write ${expected}.`)
