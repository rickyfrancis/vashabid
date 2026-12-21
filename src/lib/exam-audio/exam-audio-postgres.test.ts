// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '../exam-import/bundle'
import { formatExamImport, loadExamBundle } from '../exam-import/load'
import { bundleCopy } from '../exam-import/test-support/bundle-copy'
import { realPayload } from '../worter-import/test-support/real-payload'
import { studyLetterView } from '@/features/exam/study'
import { restApi } from '@/test/rest-api'
import { makeExamAudio, type SpeechTool } from './make-audio'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** The audio of the listening tasks in the exam import (#146), on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('importing the audio of an exam bundle (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let copy: ReturnType<typeof bundleCopy>
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-audio-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('exam_audio'))
  }, 180_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })
  beforeEach(async () => {
    copy = bundleCopy()
    for (const collection of ['exam-audio', 'exam-study-letters', 'exam-phrases', 'exam-forms', 'exam-tasks', 'media'] as const) {
      await payload.delete({ collection, overrideAccess: true, where: { id: { exists: true } } })
    }
  })
  afterEach(() => copy.drop())

  const load = () => loadExamBundle(payload, readExamBundle(copy.directory))
  const audioFiles = () => readdirSync(path.join(media, 'exam-audio')).toSorted()
  async function audioOf(key: string) {
    const { docs: [task] } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { importKey: { equals: key } } })
    const { docs } = await payload.find({ collection: 'exam-audio', depth: 0, overrideAccess: true, where: { task: { equals: task.id } } })
    return docs[0] ?? null
  }

  test('stores the recordings and dictation clips in a folder of their own, not among the public media', async () => {
    const result = await load()

    expect(formatExamImport(result)).toContain('Audio: 4 listening tasks with audio, 4 stored, 0 unchanged, 0 removed.')
    const manifest = copy.read('audio/manifest.json')
    const recording = manifest.tasks['beispiel-hoeren-1'].recording
    expect(await audioOf('beispiel-hoeren-1')).toMatchObject({
      recording: { file: `${recording.sha256}.mp3`, seconds: recording.seconds },
      sentences: [
        { file: `${manifest.tasks['beispiel-hoeren-1'].sentences[0].sha256}.mp3`, text: 'Guten Tag, Herr Okoye, hier ist die Fahrradwerkstatt Speiche.' },
        { text: 'Bitte holen Sie Ihr Fahrrad also nicht heute ab, sondern am Donnerstag ab zehn Uhr.' },
      ],
      transcript: manifest.tasks['beispiel-hoeren-1'].transcript,
    })
    // Four tasks and their five dictation clips, and the four sentences of the example study letter that have a recording.
    expect(audioFiles()).toHaveLength(4 + 5 + 4)
    expect(audioFiles()).toContain(`${recording.sha256}.mp3`)
    expect((await payload.find({ collection: 'media', overrideAccess: true })).docs.map(({ filename }) => filename)).not.toContain(`${recording.sha256}.mp3`)
  })

  test('changes nothing when the same files are imported again', async () => {
    await load()
    const before = await audioOf('beispiel-hoeren-3')
    const written = audioFiles().map((file) => statSync(path.join(media, 'exam-audio', file)).mtimeMs)

    const again = await load()

    expect(formatExamImport(again)).toContain('Audio: 4 listening tasks with audio, 0 stored, 4 unchanged, 0 removed.')
    expect(await audioOf('beispiel-hoeren-3')).toEqual(before)
    expect(audioFiles().map((file) => statSync(path.join(media, 'exam-audio', file)).mtimeMs)).toEqual(written)
  })

  test('leaves out what failed its check, and the audio of a task whose stored transcript is not the one it was made from', async () => {
    copy.change('audio/manifest.json', (manifest) => {
      manifest.tasks['beispiel-hoeren-2'].recording.check.passed = false
      manifest.tasks['beispiel-hoeren-1'].sentences[0].check.passed = false
    })
    await load()

    expect(await audioOf('beispiel-hoeren-2')).toBeNull()
    expect((await audioOf('beispiel-hoeren-1'))?.sentences?.map(({ text }) => text)).toEqual(['Bitte holen Sie Ihr Fahrrad also nicht heute ab, sondern am Donnerstag ab zehn Uhr.'])

    // An editor changes what is said; the import keeps the edit, and the audio no longer fits it.
    const { docs: [task] } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { importKey: { equals: 'beispiel-hoeren-3' } } })
    const turns = task.transcript!.turns!.map(({ speaker, text }, index) => ({ speaker, text: index === 0 ? `${text} Na?` : text }))
    await payload.update({ collection: 'exam-tasks', data: { transcript: { ...task.transcript, turns } }, id: task.id, overrideAccess: true })
    await load()

    expect(await audioOf('beispiel-hoeren-3')).toBeNull()
  })

  test('imports a bundle without audio, whose listening tasks then have none', async () => {
    await load()
    copy.removeAudio()
    const result = await load()

    expect(formatExamImport(result)).toContain('Audio: 0 listening tasks with audio, 0 stored, 0 unchanged, 4 removed.')
    expect((await payload.find({ collection: 'exam-audio', overrideAccess: true })).docs).toEqual([])
  })

  test('nobody but editors and admins reads it over the API, and nobody writes it there', async () => {
    await load()
    const api = restApi(payload)
    const [learner, editor] = [await api.account('audio learner', 'learner'), await api.account('audio editor', 'editor')]
    const read = async (as: typeof learner | null) => (await api.call('GET', 'exam-audio', as)).body?.docs

    expect(await read(null)).toBeUndefined()
    expect(await read(learner)).toBeUndefined()
    expect(await read(editor)).toHaveLength(4)
    expect((await api.call('POST', 'exam-audio', editor, { transcript: 'x' })).status).toBe(403)
  }, 30_000)

  describe('of study letters (#197)', () => {
    const speech: SpeechTool = {
      about: async () => ({ model: 'piper-tts 1.9.2', transcriber: 'faster-whisper large-v3-turbo' }),
      close: async () => {},
      speak: async ({ output, turns }) => {
        const text = turns.map(({ text: said }) => said).join(' ')
        writeFileSync(output, `${output.split('/').at(-1)}: ${text}`)
        return { channels: 1, heard: text, loudness: -18, peak: -2, seconds: 2 }
      },
    }
    const makeAudio = () => makeExamAudio(copy.directory, { limit: 0.05, speech })
    const view = async () => (await studyLetterView(payload, 'beispiel-heizung'))!.letter
    const storedName = /^[0-9a-f]{16}-[0-9a-f]{64}\.mp3$/

    test('brings the recordings into the private folder and names them in the letter; one that failed is left out', async () => {
      await makeAudio()
      copy.change('audio/manifest.json', (manifest) => {
        manifest.study['beispiel-heizung'].sentences['p2-1'].check.passed = false
      })
      const made = copy.read('audio/manifest.json').study['beispiel-heizung'].sentences
      const result = await load()

      const letter = await view()
      expect(letter.greeting.audio).toMatch(storedName)
      expect(letter.greeting.audio).toContain(made.greeting.sha256)
      expect(audioFiles()).toContain(letter.greeting.audio)
      expect(letter.sections[0].a2[0].audio).toMatch(storedName)
      expect(letter.sections[1].sentences[0].audio).toBeUndefined()
      expect(formatExamImport(result)).toContain(`Study letter audio: ${Object.keys(made).length - 1} sentences.`)

      const again = await load()
      expect(formatExamImport(again)).toContain('Study letters: 1 in the folder, 0 created, 0 updated, 1 untouched')
      expect((await view()).greeting.audio).toBe(letter.greeting.audio)
    })

    test('keeps a letter without recordings as it is', async () => {
      copy.removeAudio()
      await load()
      expect((await view()).greeting.audio).toBeUndefined()
    })

    test('gives no recording for a sentence whose text was changed since it was made', async () => {
      await makeAudio()
      await load()
      const { docs: [doc] } = await payload.find({ collection: 'exam-study-letters', depth: 0, overrideAccess: true, where: { importKey: { equals: 'beispiel-heizung' } } })
      await payload.update({
        collection: 'exam-study-letters',
        data: { greeting: { ...(doc.greeting as Record<string, unknown>), german: 'Guten Tag zusammen,' } },
        id: doc.id,
        overrideAccess: true,
      })

      const letter = await view()
      expect(letter.greeting).toMatchObject({ german: 'Guten Tag zusammen,' })
      expect(letter.greeting.audio).toBeUndefined()
      expect(letter.signOff.audio).toMatch(storedName)
    })
  })
})
