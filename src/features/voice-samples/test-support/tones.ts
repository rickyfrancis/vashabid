import { readFileSync } from 'node:fs'
import path from 'node:path'

/** A tone of 0.4 seconds as each browser records: Chrome in WebM, Firefox in Ogg, Safari in MP4. */
export const tone = (extension: 'mp4' | 'ogg' | 'webm'): Buffer =>
  readFileSync(path.resolve('src/features/voice-samples/test-support', `tone.${extension}`))
