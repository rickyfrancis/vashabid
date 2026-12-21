// @vitest-environment node
import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { bundleCopy } from '../exam-import/test-support/bundle-copy'
import { runAudioCommand } from './command'
import type { SpeechTool } from './make-audio'

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
  if (existsSync(path.join(copy.directory, 'audio'))) copy.remove('audio')
})
afterEach(() => copy.drop())

const speech = (mishear = (text: string) => text): SpeechTool => ({
  about: async () => ({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo' }),
  close: async () => {},
  speak: async ({ output, turns }) => {
    const text = turns.map(({ text: said }) => said).join(' ')
    writeFileSync(output, text)
    return { channels: 1, heard: mishear(text), loudness: -18, peak: -2, seconds: 3 }
  },
})

async function run(args: string[], tool = speech(), environment: Record<string, string> = {}) {
  const lines: string[] = []
  const code = await runAudioCommand(args, { environment, print: (line) => lines.push(line), speech: () => tool })
  return { code, output: lines.join('\n') }
}

test('makes the audio and says what it made, with what, and what a person should hear', async () => {
  const { code, output } = await run([copy.directory])

  expect(code).toBe(0)
  expect(output).toContain('Speech: piper-tts 1.9.2. Checked with: faster-whisper large-v3-turbo, at most 5% of the words different.')
  expect(output).toContain('4 listening tasks made, 0 unchanged, 0 files failed their check.')
  expect(output).toContain('Speak with an adult voice: beispiel-hoeren-4 beispiel (senior)')
  expect(output).toMatch(/Listen to these, then run pnpm exam:audio <folder> --heard <file>:\n {2}audio\/samples\/voice-/)
})

test('fails and lists the differences of a file that was not heard right; the limit is a setting', async () => {
  const mishear = (text: string) => text.replace('Donnerstag', 'Dienstag').replace('Wochenende', 'Ende')
  const failing = await run([copy.directory, '--tasks', 'beispiel-hoeren-1'], speech(mishear))
  expect(failing.code).toBe(1)
  expect(failing.output).toContain('audio/tasks/beispiel-hoeren-1.mp3 (beispiel-hoeren-1): not heard exactly: donnerstag. donnerstag → dienstag')
  expect(failing.output).toMatch(/donnerstag → dienstag\. Once more with kerstin-(tief|hell): donnerstag → dienstag\n/)

  const strict = await run([copy.directory, '--tasks', 'beispiel-hoeren-2'], speech(mishear), { EXAM_AUDIO_MAX_DIFFERENCE: '0.001' })
  expect(strict.output).toContain('at most 0.1% of the words different')
  expect(strict.code).toBe(1)
})

test('records the samples a person has heard', async () => {
  await run([copy.directory])
  const { code, output } = await run([copy.directory, '--heard', 'audio/samples/voice-kerstin.mp3'])

  expect(code).toBe(0)
  expect(output).toBe('Heard: audio/samples/voice-kerstin.mp3')
})

test('a folder must be named', async () => {
  await expect(run([])).rejects.toThrow('pnpm exam:audio <folder> [--tasks <key>,<key>] | pnpm exam:audio <folder> --heard <file> …')
})

test('says how many study letters it read aloud', async () => {
  expect((await run([copy.directory])).output).toContain('1 study letters read aloud, 0 unchanged.')
  expect((await run([copy.directory])).output).toContain('0 study letters read aloud, 1 unchanged.')
})
