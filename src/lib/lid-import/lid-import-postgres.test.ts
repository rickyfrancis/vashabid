// @vitest-environment node
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { realPayload } from '../worter-import/test-support/real-payload'
import { readCatalogue } from './catalogue'
import { formatCatalogueImport, lidPicturesFolder, loadCatalogue, loadExampleCatalogue } from './load'

/** The catalogue import on a real Postgres. Runs where a database server is configured (locally `.env.local`). */
const url = process.env.DATABASE_URL
const example = path.join(import.meta.dirname, 'example')

type Data = Record<string, unknown>

describe.skipIf(!url)('the catalogue import (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let directory: string
  let media: string
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'lid-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('lid_import'))
  }, 180_000)

  afterAll(async () => {
    await close?.()
    rmSync(media, { force: true, recursive: true })
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
  })

  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'lid-catalogue-'))
    cpSync(example, directory, { recursive: true })
    await payload.delete({ collection: 'lid-questions', overrideAccess: true, where: { id: { exists: true } } })
  })
  afterEach(() => rmSync(directory, { force: true, recursive: true }))

  async function questions() {
    const { docs } = await payload.find({ collection: 'lid-questions', depth: 0, overrideAccess: true, pagination: false, sort: 'importKey' })
    return docs as unknown as Data[]
  }

  test('brings every question in, published, with its options, answer, picture and explanation; the picture is private', async () => {
    const result = await loadCatalogue(payload, readCatalogue(directory))
    expect(result.counts).toMatchObject({ created: 10, inBundle: 10 })

    const stored = await questions()
    expect(stored.map(({ importKey }) => importKey)).toEqual([
      'allgemein-1', 'allgemein-2', 'allgemein-3', 'allgemein-4', 'allgemein-5', 'allgemein-6', 'allgemein-7', 'allgemein-8',
      'baden-wuerttemberg-1', 'bayern-1',
    ])
    const picture = stored.find(({ importKey }) => importKey === 'allgemein-4')!
    expect(picture).toMatchObject({
      _status: 'published',
      answer: 'c',
      lifecycleStatus: 'active',
      number: 4,
      state: null,
      topic: 'gesellschaft',
      explanation: { english: expect.stringContaining('post box'), german: expect.stringContaining('Briefkasten') },
      picture: { alt: expect.stringContaining('gelber Kasten'), credit: 'Vashabid', mimeType: 'image/png' },
    })
    expect((picture.options as Data[]).map(({ text }) => text)).toEqual(['eine Ampel', 'einen Mülleimer', 'einen Briefkasten', 'eine Parkuhr'])
    const file = (picture.picture as Data).file as string
    expect(readdirSync(lidPicturesFolder())).toEqual([file])
    expect(readFileSync(path.join(lidPicturesFolder(), file))).toEqual(readFileSync(path.join(example, 'pictures/briefkasten.png')))
    expect(lidPicturesFolder().startsWith(media)).toBe(true)

    const state = stored.find(({ importKey }) => importKey === 'bayern-1')!
    expect(state).toMatchObject({ number: 1, state: 'bayern', topic: 'bundesland', explanation: { english: null, german: null } })

    // Nobody but editors and admins reads the catalogue through the API.
    const learner = await payload.create({ collection: 'users', data: { displayName: 'Reader', email: 'lid-reader@example.com', password: 'correct horse battery', role: 'learner' } as never, overrideAccess: true })
    await expect(payload.find({ collection: 'lid-questions', overrideAccess: false, user: learner })).rejects.toThrow()
  })

  test('the same folder again changes nothing; a question that left it is retired and comes back with it', async () => {
    await loadCatalogue(payload, readCatalogue(directory))
    expect((await loadCatalogue(payload, readCatalogue(directory))).counts).toMatchObject({ created: 0, untouched: 10, updated: 0 })

    const file = path.join(directory, 'questions/beispiel.json')
    const all = JSON.parse(readFileSync(file, 'utf8')) as Data[]
    writeFileSync(file, JSON.stringify(all.filter(({ number, state }) => !(number === 2 && !state)).map((question) => (question.number === 3 && !question.state ? { ...question, answer: 'a' } : question))))
    const changed = await loadCatalogue(payload, readCatalogue(directory))
    expect(changed.counts).toMatchObject({ updated: 1 })
    expect(changed.archived.map(({ importKey }) => importKey)).toEqual(['allgemein-2'])
    expect(formatCatalogueImport(changed)).toContain('allgemein-2 (Wie heißt die Hauptstadt der Bundesrepublik Deutschland?)')
    const byKey = new Map((await questions()).map((question) => [question.importKey, question]))
    expect(byKey.get('allgemein-2')?.lifecycleStatus).toBe('archived')
    expect(byKey.get('allgemein-3')?.answer).toBe('a')

    writeFileSync(file, JSON.stringify(all))
    await loadCatalogue(payload, readCatalogue(directory))
    expect((await questions()).find(({ importKey }) => importKey === 'allgemein-2')?.lifecycleStatus).toBe('active')
  })

  test('a catalogue with a mistake imports nothing', async () => {
    const pictures = () => (existsSync(lidPicturesFolder()) ? readdirSync(lidPicturesFolder()) : [])
    rmSync(lidPicturesFolder(), { force: true, recursive: true })
    writeFileSync(path.join(directory, 'questions/kaputt.json'), JSON.stringify([{ number: 99 }]))
    await expect(loadCatalogue(payload, readCatalogue(directory))).rejects.toThrow(/has errors/)
    expect(await questions()).toEqual([])
    expect(pictures()).toEqual([])
  })

  test('the example comes in only while no other catalogue is there', async () => {
    expect((await loadExampleCatalogue(payload))?.counts.created).toBe(10)
    const file = path.join(directory, 'questions/beispiel.json')
    const all = JSON.parse(readFileSync(file, 'utf8')) as Data[]
    writeFileSync(file, JSON.stringify([...all, { ...all[1], number: 300 }]))
    await loadCatalogue(payload, readCatalogue(directory))
    expect(await loadExampleCatalogue(payload)).toBeNull()
  })
})
