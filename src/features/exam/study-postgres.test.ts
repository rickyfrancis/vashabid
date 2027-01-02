// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { furtherStrategyPages, strategyPage, studyLetter, studyLetters, studyLetterView } from './study'

/** The reader of study letters and strategy pages (#193), on a real Postgres with the example bundle. */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('reading study letters and strategy pages (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let copy: ReturnType<typeof bundleCopy>
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-study-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('study_read'))
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    copy = bundleCopy()
    // The letters copied below would name recordings that only the example letter has.
    copy.removeAudio()
    for (const collection of ['exam-study-letters', 'exam-strategy-pages', 'exam-phrases', 'exam-forms', 'exam-tasks', 'media'] as const) {
      await payload.delete({ collection, overrideAccess: true, where: { id: { exists: true } } })
    }
    // Two more letters, written in the opposite order of their `order`.
    for (const [key, order] of [['spaeter', 3], ['frueher', 2]] as const) {
      const letter = copy.read('study/beispiel-heizung.json')
      delete letter.topicIdea
      copy.write(`study/${key}.json`, { ...letter, key, order, situation: `Eine andere Lage: ${key}.`, title: `Brief ${key}` })
    }
    await loadExamBundle(payload, readExamBundle(copy.directory))
  }, 120_000)
  afterEach(() => copy.drop())

  const idOf = async (collection: 'exam-study-letters' | 'exam-strategy-pages', key: string) =>
    (await payload.find({ collection, depth: 0, overrideAccess: true, where: { importKey: { equals: key } } })).docs[0].id

  test('lists the published, active letters in order, as summaries', async () => {
    expect(await studyLetters(payload)).toEqual([
      { key: 'beispiel-heizung', order: 1, register: 'formal', title: 'Die Heizung ist kalt', topic: 'wohnen', topicIdea: 'Beispiel-Verlag' },
      { key: 'frueher', order: 2, register: 'formal', title: 'Brief frueher', topic: 'wohnen' },
      { key: 'spaeter', order: 3, register: 'formal', title: 'Brief spaeter', topic: 'wohnen' },
    ])
  })

  test('letters with the same order come in the order of their keys', async () => {
    const { key: _key, ...fields } = copy.read('study/beispiel-heizung.json')
    // Stored after the others, but first by key.
    await payload.create({
      collection: 'exam-study-letters',
      data: { ...fields, _status: 'published', importKey: 'a-erster', lifecycleStatus: 'active', order: 2, points: fields.points.map((text: string) => ({ text })), title: 'Brief a' } as never,
      overrideAccess: true,
    })
    expect((await studyLetters(payload)).map(({ key, order }) => [order, key])).toEqual([
      [1, 'beispiel-heizung'],
      [2, 'a-erster'],
      [2, 'frueher'],
      [3, 'spaeter'],
    ])
  })

  test('leaves out a retired letter and one that was never published', async () => {
    await payload.update({ collection: 'exam-study-letters', data: { lifecycleStatus: 'archived' } as never, id: await idOf('exam-study-letters', 'frueher'), overrideAccess: true })
    const letter = copy.read('study/beispiel-heizung.json')
    const { key: _key, ...fields } = letter
    await payload.create({
      collection: 'exam-study-letters',
      data: { ...fields, importKey: 'entwurf', order: 9, points: letter.points.map((text: string) => ({ text })), title: 'Entwurf' } as never,
      draft: true,
      overrideAccess: true,
    })
    expect((await studyLetters(payload)).map(({ key }) => key)).toEqual(['beispiel-heizung', 'spaeter'])
    expect(await studyLetterView(payload, 'frueher')).toBeNull()
    expect(await studyLetterView(payload, 'entwurf')).toBeNull()
  })

  test('gives a letter with the exam phrases its sentences link to, by key', async () => {
    const view = await studyLetterView(payload, 'beispiel-heizung')
    const file = copy.read('study/beispiel-heizung.json')
    expect(view?.letter).toEqual(file)
    expect(view?.phrases).toEqual({
      'beispiel-beschweren': {
        english: 'Unfortunately I have to complain about …',
        example: 'Leider muss ich mich über den Lärm im Treppenhaus beschweren.',
        german: 'Leider muss ich mich über … beschweren.',
        purpose: 'complain',
        register: 'formal',
      },
      'beispiel-vorschlagen': {
        english: 'How about we …?',
        example: 'Wie wäre es, wenn wir am Samstag zusammen auf den Markt gehen?',
        german: 'Wie wäre es, wenn wir …?',
        purpose: 'suggest',
        register: 'both',
      },
    })
    expect(await studyLetterView(payload, 'gibt-es-nicht')).toBeNull()
  })

  test('gives a strategy page in the language asked for, and the English one where there is none', async () => {
    expect(await strategyPage(payload, 'schreiben', 'de')).toMatchObject({ language: 'de', part: 'schreiben', title: 'So funktioniert der Teil Schreiben' })
    expect(Object.keys((await strategyPage(payload, 'schreiben', 'en'))!).sort()).toEqual(['body', 'language', 'part', 'title'])
    expect(await strategyPage(payload, 'schreiben', 'bn')).toMatchObject({ language: 'en', title: 'How the writing part works' })
    expect((await strategyPage(payload, 'schreiben', 'de'))?.body).toMatch(/^## Was verlangt wird/)
    expect(await strategyPage(payload, 'lesen-1', 'en')).toBeNull()
  })

  test('a retired strategy page is not given, and the English one stands in', async () => {
    await payload.update({ collection: 'exam-strategy-pages', data: { lifecycleStatus: 'archived' } as never, id: await idOf('exam-strategy-pages', 'schreiben.de'), overrideAccess: true })
    expect(await strategyPage(payload, 'schreiben', 'de')).toMatchObject({ language: 'en' })
  })

  const further = (name: string, order: number, language: 'de' | 'en', title: string) =>
    copy.write(`strategy/schreiben.${name}.${language}.md`, `---\npart: schreiben\npage: ${name}\norder: ${order}\nlanguage: ${language}\ntitle: ${title}\n---\n\nText.\n`)

  test('gives the further pages of a part in order, each in the language asked for or in English; the main page is never one of them (#282)', async () => {
    further('mistakes', 2, 'en', 'Typical mistakes')
    further('blocks', 1, 'en', 'Building blocks')
    further('blocks', 1, 'de', 'Bausteine')
    await loadExamBundle(payload, readExamBundle(copy.directory))
    expect((await furtherStrategyPages(payload, 'schreiben', 'de')).map(({ language, order, page, title }) => [page, order, language, title])).toEqual([
      ['blocks', 1, 'de', 'Bausteine'],
      ['linking-words', 1, 'de', 'Verbindungswörter'],
      ['mistakes', 2, 'en', 'Typical mistakes'],
    ])
    expect((await furtherStrategyPages(payload, 'schreiben', 'en')).map(({ title }) => title)).toEqual(['Building blocks', 'Linking words', 'Typical mistakes'])
    expect(await furtherStrategyPages(payload, 'lesen-1', 'en')).toEqual([])
    expect(await strategyPage(payload, 'schreiben', 'en')).toMatchObject({ title: 'How the writing part works' })
    expect(await strategyPage(payload, 'schreiben', 'de')).toMatchObject({ title: 'So funktioniert der Teil Schreiben' })

    await payload.update({ collection: 'exam-strategy-pages', data: { lifecycleStatus: 'archived' } as never, id: await idOf('exam-strategy-pages', 'schreiben.en'), overrideAccess: true })
    expect(await strategyPage(payload, 'schreiben', 'en')).toBeNull()
  })

  test('a letter and its summary carry the topic credit, where it has one (#282)', async () => {
    copy.change('study/beispiel-heizung.json', (letter) => delete letter.topicIdea)
    copy.change('study/spaeter.json', (letter) => (letter.topicIdea = 'Beispiel-Verlag'))
    await loadExamBundle(payload, readExamBundle(copy.directory))
    expect((await studyLetters(payload)).map(({ key, topicIdea }) => [key, topicIdea])).toEqual([
      ['beispiel-heizung', undefined],
      ['frueher', undefined],
      ['spaeter', 'Beispiel-Verlag'],
    ])
    expect((await studyLetter(payload, 'spaeter'))?.topicIdea).toBe('Beispiel-Verlag')
    expect(await studyLetter(payload, 'frueher')).not.toHaveProperty('topicIdea')
  })
})
