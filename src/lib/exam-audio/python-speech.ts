import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

import type { SpeechTool, SpokenFile } from './make-audio'

/**
 * The speech tool as a Python process on this computer (`scripts/exam-audio/speak.py`): Piper speaks, faster-whisper
 * transcribes again. Where its environment, voices and speech-to-text model are is in `docs/exam-audio.md`.
 */
export function pythonSpeech(environment: Record<string, string | undefined>): SpeechTool {
  const home = environment.EXAM_AUDIO_HOME?.trim() || path.join(homedir(), '.cache', 'vashabid-exam-audio')
  const python = environment.EXAM_AUDIO_PYTHON?.trim() || path.join(home, 'venv', 'bin', 'python')
  const voices = environment.EXAM_AUDIO_VOICES?.trim() || path.join(home, 'voices')
  const transcriber = environment.EXAM_AUDIO_TRANSCRIBER?.trim() || path.join(home, 'whisper', 'large-v3-turbo')
  for (const [what, where] of [['Python', python], ['The voices', voices], ['The speech-to-text model', transcriber]]) {
    if (!existsSync(where)) throw new Error(`${what} not found at ${where}: see docs/exam-audio.md`)
  }
  const threads = environment.EXAM_AUDIO_THREADS?.trim() || '2'
  const script = path.resolve(import.meta.dirname, '../../../scripts/exam-audio/speak.py')
  const child = spawn(python, [script, '--voices', voices, '--transcriber', transcriber, '--threads', threads], {
    env: { ...process.env, HF_HUB_OFFLINE: '1', OMP_NUM_THREADS: threads, PYTHONDONTWRITEBYTECODE: '1', TRANSFORMERS_OFFLINE: '1' },
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let queue = Promise.resolve()

  /** One request at a time: the tool answers in order. */
  function ask<T>(request: object): Promise<T> {
    const answer = queue.then(async () => {
      child.stdin.write(`${JSON.stringify(request)}\n`)
      const { done, value } = await lines.next()
      if (done) throw new Error('The speech tool stopped')
      const reply = JSON.parse(value) as T & { error?: string }
      if (reply.error) throw new Error(`The speech tool failed: ${reply.error}`)
      return reply
    })
    queue = answer.then(() => undefined, () => undefined)
    return answer
  }

  return {
    about: () => ask({ about: true }),
    close: async () => {
      child.stdin.end()
      await new Promise((resolve) => (child.exitCode === null ? child.once('exit', resolve) : resolve(null)))
    },
    speak: ({ output, pauseMs, turns }) =>
      ask<SpokenFile>({ output, pauseMs, turns: turns.map(({ text, voice: { model, semitones, tempo } }) => ({ text, voice: { model, semitones, tempo } })) }),
  }
}
