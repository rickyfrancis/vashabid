import { runAudioCommand } from './command'
import { pythonSpeech } from './python-speech'

try {
  process.exit(await runAudioCommand(process.argv.slice(2), { environment: process.env, print: console.info, speech: () => pythonSpeech(process.env) }))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
