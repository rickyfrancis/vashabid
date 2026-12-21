// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { readExamBundle } from '../exam-import/bundle'
import { bundleCopy } from '../exam-import/test-support/bundle-copy'
import { makeExamAudio, type SpeechJob, type SpeechTool } from './make-audio'
import { readAudioManifest } from './manifest'

/** Writes what it was given as the "sound", and hears it back as it was said, unless `mishear` changes it. */
function fakeSpeech(mishear: (text: string, job: SpeechJob) => string = (text) => text) {
  const jobs: SpeechJob[] = []
  const tool: SpeechTool = {
    about: async () => ({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo' }),
    close: async () => {},
    speak: async (job) => {
      jobs.push(job)
      const text = job.turns.map(({ text: said }) => said).join(' ')
      writeFileSync(job.output, `${job.turns.map(({ voice }) => voice.id).join(',')}: ${text}`)
      return { channels: 1, heard: mishear(text, job), loudness: -18, peak: -2, seconds: text.split(' ').length * 0.4 }
    },
  }
  return { jobs, tool }
}

const FILE = 'study/beispiel-heizung.json'
const IDS = ['greeting', 'opening-1', 'p1-1', 'p1-2', 'p1-a2-1', 'closing-1', 'sign-off']

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
  if (existsSync(path.join(copy.directory, 'audio'))) copy.removeAudio()
})
afterEach(() => copy.drop())

const make = (speech: SpeechTool, only?: string[]) => makeExamAudio(copy.directory, { limit: 0.05, only, speech })
const manifest = () => readAudioManifest(copy.directory)!
const raw = () => readFileSync(path.join(copy.directory, FILE), 'utf8')

type Sentence = { audio?: string; german: string; id: string }
const sentencesOf = (letter: Record<string, unknown>): Sentence[] => {
  const { closing, greeting, opening, sections, signOff } = letter as unknown as {
    closing: Sentence[]
    greeting: Sentence
    opening: Sentence[]
    sections: { a2: Sentence[]; sentences: Sentence[] }[]
    signOff: Sentence
  }
  return [greeting, ...opening, ...sections.flatMap(({ a2, sentences }) => [...sentences, ...a2]), ...closing, signOff]
}

describe('the recordings of study letters', () => {
  test('one clip for every sentence, A2 too, in one voice, checked, with its name in the letter', async () => {
    const { jobs, tool } = fakeSpeech()
    const report = await make(tool)

    const letter = copy.read(FILE)
    const sentences = sentencesOf(letter)
    expect(sentences.map(({ id }) => id)).toEqual(expect.arrayContaining(IDS))
    for (const { audio, id } of sentences) expect(audio).toBe(`beispiel-heizung_${id}.mp3`)

    const made = manifest().study!['beispiel-heizung']
    expect(Object.keys(made.sentences).toSorted()).toEqual(sentences.map(({ id }) => id).toSorted())
    expect(made.sentences['p1-1']).toMatchObject({ check: { passed: true }, file: 'audio/study/beispiel-heizung_p1-1.mp3', seconds: expect.any(Number) })
    expect(existsSync(path.join(copy.directory, made.sentences['p1-1'].file))).toBe(true)
    expect(report.studyMade).toEqual(['beispiel-heizung'])

    const spoken = jobs.filter(({ output }) => output.includes('/study/'))
    expect(spoken).toHaveLength(sentences.length)
    expect(new Set(spoken.map(({ turns }) => turns[0].voice.id))).toEqual(new Set([made.voice]))
    expect(['thorsten', 'kerstin']).toContain(made.voice)
    expect(spoken.every(({ turns }) => turns.length === 1 && turns[0].voice.tempo === 1)).toBe(true)
    // The voice has a sample a person can hear, like the voices of the tasks.
    expect(manifest().voices[made.voice]).toBeDefined()
    expect(manifest().samples[`audio/samples/voice-${made.voice}.mp3`]).toBeDefined()
  })

  test('writes the names into the letter and leaves the rest of its file byte for byte', async () => {
    // Laid out by hand, one sentence on one line, with an escape, as an author may write it.
    const authored = raw().replace(/\{\n\s+"id": "greeting",\n\s+"german": ("[^\n]*"),\n\s+"english": ("[^\n]*"),\n\s+"bangla": ("[^\n]*")\n\s+\}/, '{ "id": "greeting", "german": $1, "english": $2, "bangla": $3 }').replace('"Dear', '"\\u0044ear')
    copy.write(FILE, authored)
    await make(fakeSpeech().tool)

    const written = raw()
    expect(written).toContain('{ "id": "greeting", "audio": "beispiel-heizung_greeting.mp3", "german":')
    expect(written.replace(/(,\n\s*|, )"audio": "[^"]*"/g, '')).toBe(authored)
    expect(written.match(/"audio"/g)).toHaveLength(sentencesOf(copy.read(FILE)).length)

    // A second run writes nothing: the names are there.
    await make(fakeSpeech().tool)
    expect(raw()).toBe(written)
  })

  test('reads a letter in the same voice every time, and both installed voices are heard across letters', async () => {
    for (const [key, order] of [['beispiel-b', 2], ['beispiel-c', 3], ['beispiel-d', 4], ['beispiel-e', 5]] as const) {
      copy.write(`study/${key}.json`, { ...copy.read(FILE), key, order })
    }
    await make(fakeSpeech().tool)
    const voicesOf = () => Object.fromEntries(Object.entries(manifest().study!).map(([key, { voice }]) => [key, voice]))
    const first = voicesOf()
    expect(new Set(Object.values(first))).toEqual(new Set(['kerstin', 'thorsten']))

    copy.removeAudio()
    await make(fakeSpeech().tool)
    expect(voicesOf()).toEqual(first)
  })

  test('makes again only the sentence that changed, and drops the clip of one that is gone', async () => {
    await make(fakeSpeech().tool)

    const unchanged = fakeSpeech()
    const report = await make(unchanged.tool)
    expect(unchanged.jobs).toEqual([])
    expect(report).toMatchObject({ studyMade: [], studyUnchanged: 1 })

    copy.change(FILE, (letter) => {
      letter.sections[0].sentences[0].german += ' Das ist schlimm.'
      letter.sections[1].a2 = letter.sections[1].a2.slice(0, 1)
      delete letter.closing[0].audio
    })
    const gone = copy.read(FILE).opening[0].id
    const changed = fakeSpeech()
    await make(changed.tool)
    expect(changed.jobs.map(({ output }) => path.basename(output))).toEqual(['beispiel-heizung_p1-1.mp3'])
    expect(copy.read(FILE).closing[0].audio).toBe('beispiel-heizung_closing-1.mp3')

    copy.change(FILE, (letter) => {
      letter.opening[0].id = 'opening-new'
      letter.phraseTable[0].sentence = 'opening-new'
    })
    await make(fakeSpeech().tool)
    expect(existsSync(path.join(copy.directory, `audio/study/beispiel-heizung_${gone}.mp3`))).toBe(false)
    expect(manifest().study!['beispiel-heizung'].sentences[gone]).toBeUndefined()

    copy.remove(FILE)
    await make(fakeSpeech().tool)
    expect(manifest().study).toEqual({})
    expect(existsSync(path.join(copy.directory, 'audio/study/beispiel-heizung_p1-1.mp3'))).toBe(false)
  })

  test('checks each clip against its sentence: numbers as they are said; one that fails is made once more, then given to a person', async () => {
    const mishear = fakeSpeech((text) => text.replace('zwölf', 'zwei'))
    const report = await make(mishear.tool)

    const opening = mishear.jobs.filter(({ output }) => output.includes('/study/beispiel-heizung_opening-1'))
    expect(opening[0].turns[0].text).toContain('Gartenstraße zwölf in der Wohnung fünf')
    expect(opening).toHaveLength(2)
    expect(opening[1].turns[0].voice.model).toBe(opening[0].turns[0].voice.model)
    expect(opening[1].turns[0].voice.id).not.toBe(opening[0].turns[0].voice.id)
    expect(report.failed).toContainEqual(expect.objectContaining({ file: 'audio/study/beispiel-heizung_opening-1.mp3', missing: ['zwölf'], task: 'beispiel-heizung' }))
    expect(manifest().study!['beispiel-heizung'].sentences['opening-1'].check.passed).toBe(false)
    expect(manifest().samples['audio/study/beispiel-heizung_opening-1.mp3']).toMatchObject({ heard: false, kind: 'failed' })
  })

  test('is left alone when only some listening tasks are made', async () => {
    const { jobs, tool } = fakeSpeech()
    await make(tool, ['beispiel-hoeren-1'])
    expect(jobs.filter(({ output }) => output.includes('/study/'))).toEqual([])
    expect(raw()).not.toContain('"audio"')
  })
})

describe('what the checker says about study recordings', () => {
  const errors = () => readExamBundle(copy.directory).findings.filter(({ file }) => file.startsWith('audio/'))
  beforeEach(async () => {
    await make(fakeSpeech().tool)
  })

  test('nothing, for recordings made from the text as it is', () => {
    expect(errors()).toEqual([])
  })

  test('errs on a file the manifest does not know, also with no manifest at all', () => {
    copy.change(FILE, (letter) => {
      letter.greeting.audio = 'unknown.mp3'
    })
    expect(errors()).toContainEqual(expect.objectContaining({ field: 'study.beispiel-heizung.greeting', message: 'study/beispiel-heizung.json names unknown.mp3, which was not made for this sentence: run pnpm exam:audio', severity: 'error' }))
    copy.remove('audio')
    expect(errors().filter(({ severity }) => severity === 'error')).toHaveLength(sentencesOf(copy.read(FILE)).length)
  })

  test('errs on a recording made from an older text, a missing file and a changed one; a failed one only warns', async () => {
    copy.change(FILE, (letter) => {
      letter.greeting.german = 'Guten Tag,'
    })
    copy.remove('audio/study/beispiel-heizung_p1-1.mp3')
    copy.write('audio/study/beispiel-heizung_p1-2.mp3', 'something else')
    copy.change('audio/manifest.json', (json) => {
      json.study['beispiel-heizung'].sentences['p2-1'].check.passed = false
    })
    expect(errors().map(({ field, message, severity }) => ({ field, message, severity }))).toEqual([
      { field: 'study.beispiel-heizung.greeting', message: 'was made from an older text: run pnpm exam:audio', severity: 'error' },
      { field: 'study.beispiel-heizung.p1-1', message: 'audio/study/beispiel-heizung_p1-1.mp3 does not exist', severity: 'error' },
      { field: 'study.beispiel-heizung.p1-2', message: 'audio/study/beispiel-heizung_p1-2.mp3 is not the file that was checked', severity: 'error' },
      { field: 'study.beispiel-heizung.p2-1', message: 'failed its check, so it is not imported', severity: 'warning' },
    ])
    // The command still runs on such a folder, to make the audio right.
    await expect(make(fakeSpeech().tool)).resolves.toMatchObject({ studyMade: ['beispiel-heizung'] })
    expect(errors()).toEqual([])
  })

  test('warns of a recording its sentence does not name, so that a letter made again without its names is noticed', () => {
    copy.change(FILE, (letter) => {
      delete letter.greeting.audio
      delete letter.sections[0].a2[0].audio
    })
    expect(errors().map(({ field, message, severity }) => ({ field, message, severity }))).toEqual([
      { field: 'study.beispiel-heizung.greeting', message: 'has a recording that its sentence does not name: run pnpm exam:audio', severity: 'warning' },
      { field: 'study.beispiel-heizung.p1-a2-1', message: 'has a recording that its sentence does not name: run pnpm exam:audio', severity: 'warning' },
    ])
  })

  test('warns of a recording for a sentence the letter no longer has', () => {
    copy.change(FILE, (letter) => {
      letter.closing[0].id = 'closing-new'
      delete letter.closing[0].audio
      letter.phraseTable[3].sentence = 'closing-new'
    })
    expect(errors().filter(({ field }) => field === 'study.beispiel-heizung.closing-1')).toEqual([
      expect.objectContaining({ message: 'is a recording for a sentence this letter does not have: run pnpm exam:audio', severity: 'warning' }),
    ])
  })
})
