// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { bundleCopy } from '../exam-import/test-support/bundle-copy'
import { makeExamAudio, markHeard, type SpeechJob, type SpeechTool } from './make-audio'
import { readAudioManifest } from './manifest'
import { spokenGerman } from './spoken-german'

/**
 * Stands in for the speech model: it writes the words it was given as the "sound", and hears them back as they were
 * said, unless `mishear` changes them.
 */
function fakeSpeech(mishear: (text: string, job: SpeechJob) => string = (text) => text, inSilence?: string) {
  const jobs: SpeechJob[] = []
  const tool: SpeechTool = {
    about: async () => ({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo' }),
    close: async () => {},
    speak: async (job) => {
      jobs.push(job)
      const text = job.turns.map(({ text: said }) => said).join(' ')
      writeFileSync(job.output, `${job.turns.map(({ voice }) => voice.id).join(',')}: ${text}`)
      return { channels: 1, heard: mishear(text, job), inSilence, loudness: -18, peak: -2, seconds: text.split(' ').length * 0.4 }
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

  test('makes a task again when what the speech model is given changes, as with new reading rules, and no other', async () => {
    await make(fakeSpeech().tool)
    const before = manifest()
    const sentence = before.tasks['beispiel-hoeren-2'].sentences[0].text
    // Rules that read one sentence of one task differently; what they make of every other text is as before.
    const say = (text: string) => spokenGerman(text).replace(spokenGerman(sentence), `${spokenGerman(sentence)} Ja.`)

    const again = fakeSpeech()
    const report = await makeExamAudio(copy.directory, { limit: 0.05, say, speech: again.tool })

    expect(report.made).toEqual(['beispiel-hoeren-2'])
    expect(again.jobs.map(({ turns }) => turns.map(({ text }) => text).join(' ')).filter((text) => text.includes(' Ja.'))).not.toEqual([])
    expect(manifest().tasks['beispiel-hoeren-2'].made).not.toBe(before.tasks['beispiel-hoeren-2'].made)
    for (const key of Object.keys(before.tasks).filter((key) => key !== 'beispiel-hoeren-2')) {
      expect(manifest().tasks[key].made).toBe(before.tasks[key].made)
    }
  })

  test('lists a recording that was not heard as it was written, also when made once more with another voice, and gives it to a person to hear', async () => {
    const { jobs, tool } = fakeSpeech((text) => text.replace('Donnerstag', 'Dienstag'))
    const report = await make(tool, ['beispiel-hoeren-1'])
    const voice = manifest().tasks['beispiel-hoeren-1'].voices.werkstatt

    const again = { differences: ['donnerstag → dienstag'], missing: ['donnerstag'], voices: expect.stringMatching(/^kerstin-/) }
    expect(report.failed).toEqual([
      { again, differences: ['donnerstag → dienstag'], file: 'audio/tasks/beispiel-hoeren-1.mp3', missing: ['donnerstag'], task: 'beispiel-hoeren-1' },
      { again, differences: ['donnerstag → dienstag'], file: 'audio/dictation/beispiel-hoeren-1-2.mp3', missing: ['donnerstag'], task: 'beispiel-hoeren-1' },
    ])
    // Made once more each, then the first one kept, with the voice it had.
    expect(jobs.filter(({ output }) => output.includes('/tasks/'))).toHaveLength(2)
    expect(voice).toBe('kerstin')
    expect(readFileSync(path.join(copy.directory, 'audio/tasks/beispiel-hoeren-1.mp3'), 'utf8')).toMatch(/^kerstin:/)
    expect(existsSync(path.join(copy.directory, 'audio/tasks/beispiel-hoeren-1-again.mp3'))).toBe(false)
    expect(manifest().tasks['beispiel-hoeren-1'].recording.check).toMatchObject({ heard: expect.stringContaining('Dienstag'), passed: false })
    expect(manifest().samples['audio/tasks/beispiel-hoeren-1.mp3']).toMatchObject({ heard: false, kind: 'failed' })
  })

  test('a recording that fails is made once more with other voices of the same gender; if that passes, the task keeps them', async () => {
    const { jobs, tool } = fakeSpeech((text, job) => (job.turns.some(({ voice }) => voice.id === 'kerstin-tief') ? text.split(' ').slice(0, -10).join(' ') : text))
    const report = await make(tool, ['beispiel-hoeren-3'])
    const first = jobs.find(({ output }) => output.endsWith('beispiel-hoeren-3.mp3'))!.turns.map(({ voice }) => voice.id)

    expect(first).toContain('kerstin-tief')
    expect(report.failed).toEqual([])
    const { recording, voices } = manifest().tasks['beispiel-hoeren-3']
    expect(recording.check.passed).toBe(true)
    expect(voices.mira).toMatch(/^kerstin/)
    expect(voices.mira).not.toBe('kerstin-tief')
    expect(voices.jonas).toMatch(/^thorsten/)
    expect(voices.jonas).not.toBe(first[copy.read('tasks/beispiel-hoeren-3.json').transcript.turns.findIndex(({ speaker }: { speaker: string }) => speaker === 'jonas')])
    expect(new Set(Object.values(voices)).size).toBe(2)
    expect(manifest().samples['audio/tasks/beispiel-hoeren-3.mp3']).toBeUndefined()

    // The next run finds it made, with the voices it has now.
    const again = fakeSpeech()
    expect((await make(again.tool, ['beispiel-hoeren-3'])).made).toEqual([])
  })

  test("a dictation clip that fails is made once more with another variant of its speaker's voice", async () => {
    const { tool } = fakeSpeech((text, job) => (job.output.includes('/dictation/') && job.turns[0].voice.id === 'kerstin' ? text.replace('Donnerstag', 'Dienstag') : text))
    const report = await make(tool, ['beispiel-hoeren-1'])

    expect(report.failed).toEqual([])
    const { sentences, voices } = manifest().tasks['beispiel-hoeren-1']
    expect(voices.werkstatt).toBe('kerstin')
    expect(sentences[1]).toMatchObject({ check: { passed: true }, voice: expect.stringMatching(/^kerstin-(tief|hell)$/) })
    expect(sentences[0].voice).toBeUndefined()
    expect(manifest().voices[sentences[1].voice!]).toMatchObject({ licence: { name: 'CC0-1.0' } })
  })

  test('words heard in the silence after the last word do not count, and are kept with the check; words within do', async () => {
    const trailing = fakeSpeech(undefined, 'Untertitelung des ZDF, 2020')
    expect((await make(trailing.tool, ['beispiel-hoeren-2'])).failed).toEqual([])
    expect(manifest().tasks['beispiel-hoeren-2'].recording.check).toMatchObject({ difference: 0, ignored: 'Untertitelung des ZDF, 2020', passed: true })

    copy.remove('audio')
    const within = fakeSpeech((text) => `${text} Untertitelung des ZDF, 2020`)
    expect((await make(within.tool, ['beispiel-hoeren-2'])).failed.map(({ file }) => file)).toContain('audio/tasks/beispiel-hoeren-2.mp3')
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

  test('keeps what it made when a run stops half-way: the manifest is written after each task, never with a file it removed', async () => {
    await make(fakeSpeech().tool)
    copy.change('tasks/beispiel-hoeren-1.json', (task) => {
      task.transcript.turns[0].text += ' Bis bald!'
    })
    copy.change('tasks/beispiel-hoeren-2.json', (task) => {
      task.transcript.turns[0].text += ' Schönes Wochenende!'
    })
    const { tool } = fakeSpeech()
    let spoken = 0
    const speak = tool.speak
    tool.speak = async (job) => {
      if (job.output.includes('beispiel-hoeren-2')) throw new Error('The speech tool stopped')
      spoken++
      return speak(job)
    }
    await expect(make(tool)).rejects.toThrow('The speech tool stopped')

    expect(spoken).toBeGreaterThan(0)
    const { tasks } = manifest()
    expect(tasks['beispiel-hoeren-1'].sentences[0].text).toBe('Guten Tag, Herr Okoye, hier ist die Fahrradwerkstatt Speiche.')
    expect(tasks['beispiel-hoeren-1'].made).not.toBe(undefined)
    // The changed task lost its old audio, and the manifest knows it.
    expect(tasks['beispiel-hoeren-2']).toBeUndefined()
    for (const { recording, sentences } of Object.values(tasks)) {
      for (const { file } of [recording, ...sentences]) expect(existsSync(path.join(copy.directory, file))).toBe(true)
    }
    expect(existsSync(path.join(copy.directory, 'audio/manifest.json.tmp'))).toBe(false)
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
