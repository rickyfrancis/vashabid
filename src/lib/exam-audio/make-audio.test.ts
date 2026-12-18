// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { bundleCopy } from '../exam-import/test-support/bundle-copy'
import { makeExamAudio, markHeard, type SpeechJob, type SpeechTool } from './make-audio'
import { readAudioManifest } from './manifest'

/**
 * Stands in for the speech model: it writes the words it was given as the "sound", and hears them back as they were
 * said, unless `mishear` changes them.
 */
function fakeSpeech(mishear: (text: string) => string = (text) => text) {
  const jobs: SpeechJob[] = []
  const tool: SpeechTool = {
    about: async () => ({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo' }),
    close: async () => {},
    speak: async (job) => {
      jobs.push(job)
      const text = job.turns.map(({ text: said }) => said).join(' ')
      writeFileSync(job.output, `${job.turns.map(({ voice }) => voice.id).join(',')}: ${text}`)
      return { channels: 1, heard: mishear(text), loudness: -18, peak: -2, seconds: text.split(' ').length * 0.4 }
    },
  }
  return { jobs, tool }
}

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
  if (existsSync(path.join(copy.directory, 'audio'))) copy.remove('audio')
})
afterEach(() => copy.drop())

const make = (speech: SpeechTool, only?: string[]) => makeExamAudio(copy.directory, { limit: 0.05, only, speech })
const manifest = () => readAudioManifest(copy.directory)!

describe('making the audio of an exam bundle', () => {
  test('makes one recording for each listening task and one clip for each sentence of Teil 1 and 2 with a number, time, date or name', async () => {
    const { jobs, tool } = fakeSpeech()
    const report = await make(tool)

    expect(report.made.toSorted()).toEqual(['beispiel-hoeren-1', 'beispiel-hoeren-2', 'beispiel-hoeren-3', 'beispiel-hoeren-4'])
    const task = manifest().tasks['beispiel-hoeren-1']
    expect(task).toMatchObject({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo', voices: { werkstatt: expect.any(String) } })
    expect(task.transcript).toMatch(/^[0-9a-f]{64}$/)
    expect(task.recording).toMatchObject({ check: { difference: 0, passed: true }, file: 'audio/tasks/beispiel-hoeren-1.mp3', seconds: expect.any(Number) })
    expect(existsSync(path.join(copy.directory, task.recording.file))).toBe(true)
    expect(task.sentences.map(({ text }) => text)).toEqual([
      'Guten Tag, Herr Okoye, hier ist die Fahrradwerkstatt Speiche.',
      'Bitte holen Sie Ihr Fahrrad also nicht heute ab, sondern am Donnerstag ab zehn Uhr.',
    ])
    expect(task.sentences[1]).toMatchObject({ check: { passed: true }, file: 'audio/dictation/beispiel-hoeren-1-2.mp3' })
    expect(manifest().tasks['beispiel-hoeren-3'].sentences).toEqual([])

    // Every turn with the voice of its speaker, a speaker keeping theirs.
    const conversation = jobs.find(({ output }) => output.endsWith('beispiel-hoeren-3.mp3'))!
    const { voices } = manifest().tasks['beispiel-hoeren-3']
    expect(voices.mira).not.toBe(voices.jonas)
    expect(conversation.turns.map(({ voice }) => voice.id)).toEqual(copy.read('tasks/beispiel-hoeren-3.json').transcript.turns.map(({ speaker }: { speaker: string }) => voices[speaker]))
    expect(manifest().voices[voices.mira]).toMatchObject({ licence: { name: 'CC0-1.0' } })
    expect(readFileSync(path.join(copy.directory, 'audio/LICENCES.md'), 'utf8')).toContain('CC0-1.0')
  })

  test('sends numbers to the speech model as words', async () => {
    copy.change('tasks/beispiel-hoeren-1.json', (task) => {
      task.transcript.turns[0].text = 'Ihr Termin ist am 3.4. um 9:30 Uhr. Er kostet 12,50 €.'
    })
    const { jobs, tool } = fakeSpeech()
    await make(tool, ['beispiel-hoeren-1'])

    expect(jobs[0].turns[0].text).toBe('Ihr Termin ist am dritten Vierten um neun Uhr dreißig. Er kostet zwölf Euro fünfzig.')
  })

  test('makes nothing again while transcript, voices and model are the same, and a task again once its transcript changes', async () => {
    await make(fakeSpeech().tool)
    const before = manifest()

    const again = fakeSpeech()
    const unchanged = await make(again.tool)
    expect(unchanged.made).toEqual([])
    expect(again.jobs).toEqual([])
    expect(manifest()).toEqual(before)

    copy.change('tasks/beispiel-hoeren-2.json', (task) => {
      task.transcript.turns[0].text += ' Schönes Wochenende!'
    })
    const changed = fakeSpeech()
    expect((await make(changed.tool)).made).toEqual(['beispiel-hoeren-2'])
    expect(manifest().tasks['beispiel-hoeren-2'].transcript).not.toBe(before.tasks['beispiel-hoeren-2'].transcript)
    expect(manifest().tasks['beispiel-hoeren-2'].voices).toEqual(before.tasks['beispiel-hoeren-2'].voices)

    const otherModel = fakeSpeech()
    otherModel.tool.about = async () => ({ model: 'piper-tts 1.10.0', transcriber: 'faster-whisper large-v3-turbo' })
    expect((await make(otherModel.tool)).made).toHaveLength(4)
  })

  test('lists a recording that was not heard as it was written, with the difference, and gives it to a person to hear', async () => {
    const { tool } = fakeSpeech((text) => text.replace('Donnerstag', 'Dienstag'))
    const report = await make(tool, ['beispiel-hoeren-1'])

    expect(report.failed).toEqual([
      { differences: ['donnerstag → dienstag'], file: 'audio/tasks/beispiel-hoeren-1.mp3', missing: ['donnerstag'], task: 'beispiel-hoeren-1' },
      { differences: ['donnerstag → dienstag'], file: 'audio/dictation/beispiel-hoeren-1-2.mp3', missing: ['donnerstag'], task: 'beispiel-hoeren-1' },
    ])
    expect(manifest().tasks['beispiel-hoeren-1'].recording.check).toMatchObject({ heard: expect.stringContaining('Dienstag'), passed: false })
    expect(manifest().samples['audio/tasks/beispiel-hoeren-1.mp3']).toMatchObject({ heard: false, kind: 'failed' })
  })

  test('checks an unchanged file again by what was heard, with the limit of now, without making it again', async () => {
    const mishear = fakeSpeech((text) => text.replace('Wolken', 'Volken'))
    await makeExamAudio(copy.directory, { limit: 0.001, only: ['beispiel-hoeren-2'], speech: mishear.tool })
    expect(manifest().tasks['beispiel-hoeren-2'].recording.check.passed).toBe(false)

    const again = fakeSpeech()
    const report = await makeExamAudio(copy.directory, { limit: 0.05, only: ['beispiel-hoeren-2'], speech: again.tool })

    expect(again.jobs.filter(({ output }) => !output.includes('/samples/'))).toEqual([])
    // A short sentence with the same word wrong is still more than 5 % off.
    expect(report.failed.map(({ file }) => file)).toEqual(['audio/dictation/beispiel-hoeren-2-2.mp3'])
    expect(manifest().tasks['beispiel-hoeren-2'].recording.check).toMatchObject({ differences: ['wolken → volken'], passed: true })
    expect(report.toHear).not.toContain('audio/tasks/beispiel-hoeren-2.mp3')
  })

  test('writes a sample of every voice for a person to hear, and keeps who has heard it while it stays the same', async () => {
    const report = await make(fakeSpeech().tool)
    const voices = new Set(Object.values(manifest().tasks).flatMap(({ voices: chosen }) => Object.values(chosen)))
    const samples = Object.entries(manifest().samples).filter(([, { kind }]) => kind === 'voice')

    expect(samples.map(([, { of }]) => of).toSorted()).toEqual([...voices].toSorted())
    expect(report.toHear).toEqual(samples.map(([file]) => file))
    const [first] = samples[0]
    expect(markHeard(copy.directory, [first])).toEqual([first])
    expect(manifest().samples[first].heard).toBe(true)
    expect((await make(fakeSpeech().tool)).toHear).not.toContain(first)
    expect(() => markHeard(copy.directory, ['audio/samples/nobody.mp3'])).toThrow(/audio\/samples\/nobody.mp3/)
  })

  test('makes no audio for a task with a speaker no voice fits, and says so; and where an adult voice speaks for someone else', async () => {
    copy.change('tasks/beispiel-hoeren-3.json', (task) => {
      task.transcript.speakers[1].ageGroup = 'child'
    })
    const report = await make(fakeSpeech().tool)

    expect(report.unfitting).toEqual([{ ageGroup: 'child', gender: 'male', speaker: 'jonas', task: 'beispiel-hoeren-3' }])
    expect(manifest().tasks['beispiel-hoeren-3']).toBeUndefined()
    expect(report.standIns.map(({ ageGroup, speaker }) => `${speaker} (${ageGroup})`)).toEqual(['beispiel (senior)', 'schueler (teenager)'])
  })
})
