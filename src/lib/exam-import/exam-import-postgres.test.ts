// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { openConflictOfDocument } from '../worter-import/conflict-view'
import { resolveImportConflict } from '../worter-import/conflict-actions'
import { realPayload } from '../worter-import/test-support/real-payload'
import { readExamBundle } from './bundle'
import { formatExamImport, loadExamBundle } from './load'
import { seedExamTasks } from '../payload/seed/seedExamTasks'
import { bundleCopy } from './test-support/bundle-copy'

/** The exam import on a real Postgres. Runs where a database server is configured (locally `.env.local`). */
const url = process.env.DATABASE_URL

type Data = Record<string, unknown>
const announcement = 'tasks/beispiel-hoeren-1.json'

describe.skipIf(!url)('the exam import (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let copy: ReturnType<typeof bundleCopy>
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('exam_import'))
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    copy = bundleCopy()
    for (const collection of ['exam-forms', 'exam-tasks', 'exam-phrases', 'exam-study-letters', 'exam-strategy-pages', 'import-conflicts', 'media'] as const) {
      await payload.delete({ collection, overrideAccess: true, where: { id: { exists: true } } })
    }
  })
  afterEach(() => copy.drop())

  const load = () => loadExamBundle(payload, readExamBundle(copy.directory))
  const counts = ({ collections }: Awaited<ReturnType<typeof load>>) =>
    Object.fromEntries(
      collections.map(({ collection, counts: { archived, conflicts, created, untouched, updated } }) => [
        collection,
        { archived, conflicts, created, untouched, updated },
      ]),
    )
  const none = { archived: 0, conflicts: 0, created: 0, untouched: 0, updated: 0 }

  async function stored(collection: 'exam-forms' | 'exam-tasks', key: string, draft = false) {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      draft,
      overrideAccess: true,
      where: { importKey: { equals: key } },
    })
    expect(docs).toHaveLength(1)
    return docs[0] as unknown as Data & { id: number }
  }

  const edit = (id: number, data: Data, collection: 'exam-forms' | 'exam-tasks' = 'exam-tasks', draft = false) =>
    payload.update({ collection, data: data as never, draft, id, overrideAccess: true })

  const idsOf = (keys: string[]) => Promise.all(keys.map(async (key) => (await stored('exam-tasks', key)).id))

  /** An editor takes what the bundle brings for a document with an open import conflict. */
  async function take(collection: 'exam-forms' | 'exam-tasks', id: number) {
    const conflict = (await openConflictOfDocument(payload, collection, id))!
    const req = { payload, transactionID: (await payload.db.beginTransaction())! }
    await resolveImportConflict(payload, {
      action: 'take',
      conflict: conflict.conflictID,
      incomingFingerprint: conflict.incomingFingerprint,
      req,
      user: { accountStatus: 'active', collection: 'users', id: await anEditor(), role: 'editor' },
    })
    await payload.db.commitTransaction(req.transactionID)
  }

  test('brings in every task and the form with its tasks in order, published', async () => {
    const result = await load()
    expect(counts(result)).toEqual({
      'exam-forms': { ...none, created: 1 },
      'exam-phrases': { ...none, created: 4 },
      'exam-strategy-pages': { ...none, created: 4 },
      'exam-study-letters': { ...none, created: 1 },
      'exam-tasks': { ...none, created: 15 },
    })

    const task = await stored('exam-tasks', 'beispiel-hoeren-3')
    expect(task).toMatchObject({
      _status: 'published',
      level: 'B1',
      lifecycleStatus: 'active',
      part: 'hoeren-3',
      pool: 'practice',
      topic: 'arbeit',
      transcript: {
        place: 'Pausenraum in einer Großküche',
        speakers: [
          { ageGroup: 'adult', gender: 'female', key: 'mira', name: 'Mira' },
          { ageGroup: 'adult', gender: 'male', key: 'jonas', name: 'Jonas' },
        ],
      },
    })
    expect(task.items).toMatchObject([
      { answer: 'richtig', type: 'true-false' },
      { answer: 'a', options: [{ text: 'Am Freitag früher arbeiten.' }, {}, {}], type: 'choice' },
    ])

    const form = await stored('exam-forms', 'form-99')
    const ids = await Promise.all(copy.read('forms/form-99.json').tasks.map(async (key: string) => (await stored('exam-tasks', key)).id))
    expect(form).toMatchObject({ number: 99, tasks: ids, title: 'Beispielprüfung (Auszug)' })
  })

  test('the photo is stored once, with its description and credit', async () => {
    await load()
    await load()
    const { docs } = await payload.find({ collection: 'media', overrideAccess: true })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      alt: expect.stringContaining('Markt'),
      source: { attribution: 'Vashabid', licenseName: 'CC0 1.0' },
    })
    expect(readdirSync(media)).toContain(docs[0].filename)
    expect((await stored('exam-tasks', 'beispiel-sprechen-2')).photo).toBe(docs[0].id)
  })

  test('a second import of the same folder writes nothing', async () => {
    await load()
    const before = await stored('exam-tasks', 'beispiel-lesen-2')
    const writes = [vi.spyOn(payload, 'create'), vi.spyOn(payload, 'update')]
    expect(counts(await load())).toEqual({
      'exam-forms': { ...none, untouched: 1 },
      'exam-phrases': { ...none, untouched: 4 },
      'exam-strategy-pages': { ...none, untouched: 4 },
      'exam-study-letters': { ...none, untouched: 1 },
      'exam-tasks': { ...none, untouched: 15 },
    })
    for (const write of writes) expect(write).not.toHaveBeenCalled()
    expect(await stored('exam-tasks', 'beispiel-lesen-2')).toEqual(before)
  })

  describe("exam items' grammar topics (#147)", () => {
    test('are stored with their items; a topic Vashabid does not have is named as a warning', async () => {
      const result = await load()
      expect(((await stored('exam-tasks', 'beispiel-lesen-5')).items as Data[]).map((item) => item.grammarTopic)).toEqual([
        null,
        'subordinate-clauses',
        'perfekt-haben',
        null,
        'subordinate-clauses',
        null,
      ])
      // This database has no grammar topics at all.
      expect(result.unknownGrammarTopics).toEqual([
        { item: 2, task: 'beispiel-lesen-5', topic: 'subordinate-clauses' },
        { item: 3, task: 'beispiel-lesen-5', topic: 'perfekt-haben' },
        { item: 5, task: 'beispiel-lesen-5', topic: 'subordinate-clauses' },
      ])
      expect(formatExamImport(result)).toContain('No grammar topic with this key, so no link to one:\n  beispiel-lesen-5 item 2: subordinate-clauses')

      await payload.create({
        collection: 'grammar-topics',
        data: { _status: 'draft', importKey: 'perfekt-haben', name: 'Perfekt mit haben', slug: 'perfekt-haben' } as never,
        draft: true,
        overrideAccess: true,
      })
      const again = await load()
      expect(again.unknownGrammarTopics.map(({ topic }) => topic)).toEqual(['subordinate-clauses', 'subordinate-clauses'])
      await payload.delete({ collection: 'grammar-topics', overrideAccess: true, where: { importKey: { equals: 'perfekt-haben' } } })
    })
  })

  describe('exam phrases (#147)', () => {
    const phrase = async (key: string) =>
      (await payload.find({ collection: 'exam-phrases', depth: 0, overrideAccess: true, where: { importKey: { equals: key } } })).docs[0] as unknown as Data

    test('are brought in published and active, with purpose, register and example', async () => {
      await load()
      expect(await phrase('beispiel-vorschlagen')).toMatchObject({
        _status: 'published',
        english: 'How about we …?',
        example: 'Wie wäre es, wenn wir am Samstag zusammen auf den Markt gehen?',
        german: 'Wie wäre es, wenn wir …?',
        lifecycleStatus: 'active',
        purpose: 'suggest',
        register: 'both',
      })
    })

    test('a changed phrase is updated; one that left the folder is retired, not deleted, and comes back', async () => {
      await load()
      const { id } = await phrase('beispiel-ablehnen')
      copy.change('phrases/beispiel.json', (phrases) => {
        phrases[0].english = 'Sadly I must complain about …'
        phrases.splice(2, 1)
      })
      const result = await load()
      expect(counts(result)['exam-phrases']).toEqual({ ...none, archived: 1, untouched: 2, updated: 1 })
      expect(formatExamImport(result)).toContain('Exam phrases: 3 in the folder')
      expect(await phrase('beispiel-beschweren')).toMatchObject({ english: 'Sadly I must complain about …' })
      expect(await phrase('beispiel-ablehnen')).toMatchObject({ archivedByImport: true, id, lifecycleStatus: 'archived' })

      // The study letter links to phrases, so it goes with them.
      copy.remove('phrases')
      copy.remove('study')
      expect(counts(await load())['exam-phrases']).toMatchObject({ archived: 3 })
    })

    test('an edited phrase is kept and reported', async () => {
      await load()
      const { id } = await phrase('beispiel-zustimmen')
      await edit(id as number, { example: 'Ich bin ganz deiner Meinung.' }, 'exam-phrases' as never)
      const result = await load()
      expect(counts(result)['exam-phrases']).toEqual({ ...none, untouched: 4 })
      expect(formatExamImport(result)).toContain('beispiel-zustimmen (Ich bin ganz deiner Meinung.)')
    })
  })

  describe('study letters and strategy pages (#193)', () => {
    const letter = async (key = 'beispiel-heizung') =>
      (await payload.find({ collection: 'exam-study-letters', depth: 0, draft: true, overrideAccess: true, where: { importKey: { equals: key } } })).docs[0] as unknown as Data & { id: number }
    const page = async (key: string) =>
      (await payload.find({ collection: 'exam-strategy-pages', depth: 0, draft: true, overrideAccess: true, where: { importKey: { equals: key } } })).docs[0] as unknown as Data & { id: number }
    const of = (result: Awaited<ReturnType<typeof load>>, collection: string) => counts(result)[collection as 'exam-forms']

    test('are brought in published and active, and read back as their files hold them', async () => {
      // The stored names of recordings are not the file's: they say what the sentence was made from (#197).
      copy.removeAudio()
      await load()
      const file = copy.read('study/beispiel-heizung.json')
      expect(await letter()).toMatchObject({
        _status: 'published',
        lifecycleStatus: 'active',
        order: 1,
        register: 'formal',
        signature: 'Maria Beispiel',
        title: 'Die Heizung ist kalt',
        topic: 'wohnen',
      })
      const { greeting, opening, sections, closing, signOff, criteria, phraseTable } = (await letter()) as Data
      expect({ greeting, opening, sections, closing, signOff, criteria, phraseTable }).toEqual({
        closing: file.closing,
        criteria: file.criteria,
        greeting: file.greeting,
        opening: file.opening,
        phraseTable: file.phraseTable,
        sections: file.sections,
        signOff: file.signOff,
      })
      expect((await letter()).points).toMatchObject(file.points.map((text: string) => ({ text })))
      expect(await page('schreiben.en')).toMatchObject({
        _status: 'published',
        language: 'en',
        lifecycleStatus: 'active',
        part: 'schreiben',
        title: 'How the writing part works',
      })
      expect(((await page('schreiben.de')) as Data).body).toMatch(/^## Was verlangt wird/)
    })

    test('a bundle without the two folders still imports', async () => {
      copy.remove('study')
      copy.remove('strategy')
      expect(counts(await load())).toEqual({
        'exam-forms': { ...none, created: 1 },
        'exam-phrases': { ...none, created: 4 },
        'exam-strategy-pages': none,
        'exam-study-letters': none,
        'exam-tasks': { ...none, created: 15 },
      })
    })

    test('a changed letter or page is updated, and the next import leaves it alone', async () => {
      await load()
      copy.change('study/beispiel-heizung.json', (value) => {
        value.sections[1].a2[0].german = 'Ich habe geschaut. Es geht nicht.'
        value.title = 'Kalte Heizung'
      })
      copy.write('strategy/schreiben.en.md', '---\npart: schreiben\nlanguage: en\ntitle: Writing\n---\n\n## Time\n\nAbout 20 minutes.\n')
      const result = await load()
      expect(of(result, 'exam-study-letters')).toEqual({ ...none, updated: 1 })
      expect(of(result, 'exam-strategy-pages')).toEqual({ ...none, untouched: 3, updated: 1 })
      expect(await letter()).toMatchObject({ title: 'Kalte Heizung', sections: expect.arrayContaining([expect.objectContaining({ a2: [expect.objectContaining({ german: 'Ich habe geschaut. Es geht nicht.' })] })]) })
      expect(await page('schreiben.en')).toMatchObject({ body: '## Time\n\nAbout 20 minutes.', title: 'Writing' })
      expect(of(await load(), 'exam-study-letters')).toEqual({ ...none, untouched: 1 })
    })

    test('a letter that left the folder is retired, not deleted, and comes back with its file', async () => {
      await load()
      const { id } = await letter()
      const file = copy.read('study/beispiel-heizung.json')
      copy.remove('study/beispiel-heizung.json')
      copy.remove('strategy/schreiben.de.md')
      const result = await load()
      expect(of(result, 'exam-study-letters')).toEqual({ ...none, archived: 1 })
      expect(of(result, 'exam-strategy-pages')).toEqual({ ...none, archived: 1, untouched: 3 })
      expect(await letter()).toMatchObject({ archivedByImport: true, id, lifecycleStatus: 'archived' })
      expect(formatExamImport(result)).toContain('beispiel-heizung (Die Heizung ist kalt)')

      copy.write('study/beispiel-heizung.json', file)
      expect(of(await load(), 'exam-study-letters')).toEqual({ ...none, updated: 1 })
      expect(await letter()).toMatchObject({ id, lifecycleStatus: 'active' })
    })

    test('a letter an editor has corrected is kept and reported; what the folder brings new is an import conflict', async () => {
      await load()
      const { id, sections } = (await letter()) as Data & { id: number; sections: { sentences: { german: string }[] }[] }
      const fixed = structuredClone(sections)
      fixed[0].sentences[0].german = 'Seit einer Woche bleibt die Heizung in meiner Wohnung leider kalt.'
      await payload.update({ collection: 'exam-study-letters', data: { sections: fixed } as never, id, overrideAccess: true })
      const kept = await load()
      expect(of(kept, 'exam-study-letters')).toEqual({ ...none, untouched: 1 })
      expect(formatExamImport(kept)).toContain('beispiel-heizung (Die Heizung ist kalt)')
      expect(((await letter()) as Data).sections).toEqual(fixed)

      copy.change('study/beispiel-heizung.json', (value) => (value.title = 'Neuer Titel'))
      expect(of(await load(), 'exam-study-letters')).toEqual({ ...none, conflicts: 1 })
      expect(await letter()).toMatchObject({ title: 'Die Heizung ist kalt' })
    })

    const credit = (file: string, name: string | undefined) => copy.change(file, (value) => (value.topicIdea = name))
    const tips = (order = 1, body = 'Tipp.') => `---\npart: schreiben\npage: tips\norder: ${order}\nlanguage: en\ntitle: Tips\n---\n\n${body}\n`
    const task = async () =>
      (await payload.find({ collection: 'exam-tasks', depth: 0, draft: true, overrideAccess: true, where: { importKey: { equals: 'beispiel-schreiben' } } })).docs[0] as unknown as Data & { id: number }
    const schreiben = 'tasks/beispiel-schreiben.json'

    test('the topic credit of a letter and of a Schreiben task is stored, updated and removed again (#282)', async () => {
      credit('study/beispiel-heizung.json', 'Beispiel-Verlag')
      credit(schreiben, 'Beispiel-Verlag')
      await load()
      expect((await letter()).topicIdea).toBe('Beispiel-Verlag')
      expect((await task()).topicIdea).toBe('Beispiel-Verlag')
      const again = await load()
      expect(of(again, 'exam-study-letters')).toEqual({ ...none, untouched: 1 })
      expect(of(again, 'exam-tasks')).toEqual({ ...none, untouched: 15 })

      credit('study/beispiel-heizung.json', undefined)
      credit(schreiben, undefined)
      const without = await load()
      expect(of(without, 'exam-study-letters')).toEqual({ ...none, updated: 1 })
      expect(of(without, 'exam-tasks')).toEqual({ ...none, untouched: 14, updated: 1 })
      expect([(await letter()).topicIdea ?? null, (await task()).topicIdea ?? null]).toEqual([null, null])
    })

    test('documents from before the topic credit and further pages are re-imported unchanged or updated, never as a conflict (#282)', async () => {
      credit('study/beispiel-heizung.json', undefined)
      credit(schreiben, undefined)
      await load()
      // What the import before this change wrote: a fingerprint over the fields there were, and empty new columns.
      for (const doc of [await letter(), await task(), await page('schreiben.en')]) {
        expect(doc.importFingerprintFields).not.toEqual(expect.arrayContaining(['topicIdea']))
        expect(doc.importFingerprintFields).not.toEqual(expect.arrayContaining(['page']))
        expect(doc.edited ?? false).toBe(false)
      }
      const same = await load()
      for (const collection of ['exam-study-letters', 'exam-strategy-pages', 'exam-tasks']) {
        expect(of(same, collection)).toMatchObject({ conflicts: 0, created: 0, updated: 0 })
      }
      // An editor saving such a letter unchanged does not make it an edited one.
      await payload.update({ collection: 'exam-study-letters', data: { title: 'Die Heizung ist kalt' } as never, id: (await letter()).id, overrideAccess: true })
      expect((await letter()).edited ?? false).toBe(false)

      credit('study/beispiel-heizung.json', 'Beispiel-Verlag')
      credit(schreiben, 'Beispiel-Verlag')
      const credited = await load()
      expect(of(credited, 'exam-study-letters')).toEqual({ ...none, updated: 1 })
      expect(of(credited, 'exam-tasks')).toEqual({ ...none, untouched: 14, updated: 1 })
    })

    test('a credit an editor wrote or changed is kept, and counts as their edit (#282)', async () => {
      await load()
      await payload.update({ collection: 'exam-study-letters', data: { topicIdea: 'Muster-Verlag' } as never, id: (await letter()).id, overrideAccess: true })
      await payload.update({ collection: 'exam-tasks', data: { topicIdea: 'Muster-Verlag' } as never, id: (await task()).id, overrideAccess: true })
      const result = await load()
      expect(of(result, 'exam-study-letters')).toEqual({ ...none, untouched: 1 })
      expect([(await letter()).topicIdea, (await task()).topicIdea, (await letter()).edited]).toEqual(['Muster-Verlag', 'Muster-Verlag', true])
    })

    test('a published document keeps to the rules of its credit and page in the admin area (#282)', async () => {
      await load()
      const update = async (collection: 'exam-study-letters' | 'exam-strategy-pages' | 'exam-tasks', id: number, data: Data) =>
        payload.update({ collection, data: { ...data, _status: 'published' } as never, id, overrideAccess: true })
      await expect(update('exam-study-letters', (await letter()).id, { topicIdea: 'x'.repeat(61) })).rejects.toThrow(/Topic/i)
      await expect(update('exam-tasks', (await task()).id, { topicIdea: 'Beispiel\nVerlag' })).rejects.toThrow()
      await expect(update('exam-strategy-pages', (await page('schreiben.en')).id, { page: 'tips' })).rejects.toThrow(/order/i)
    })

    test('further strategy pages are stored beside the main page under their own keys (#282)', async () => {
      copy.write('strategy/schreiben.tips.en.md', tips(2))
      const result = await load()
      expect(of(result, 'exam-strategy-pages')).toEqual({ ...none, created: 5 })
      expect(await page('schreiben.tips.en')).toMatchObject({ order: 2, page: 'tips', part: 'schreiben', title: 'Tips' })
      expect((await page('schreiben.en')).page ?? null).toBeNull()

      copy.write('strategy/schreiben.tips.en.md', tips(1))
      expect(of(await load(), 'exam-strategy-pages')).toEqual({ ...none, untouched: 4, updated: 1 })
      copy.remove('strategy/schreiben.tips.en.md')
      expect(of(await load(), 'exam-strategy-pages')).toEqual({ ...none, archived: 1, untouched: 4 })
    })

    test('only admins and editors read either collection through the API', async () => {
      await load()
      const as = (role?: string) => ({ overrideAccess: false as const, ...(role ? { user: { accountStatus: 'active', collection: 'users', id: 1, role } as never } : {}) })
      for (const collection of ['exam-study-letters', 'exam-strategy-pages'] as const) {
        for (const role of [undefined, 'learner']) {
          await expect(payload.find({ collection, ...as(role) })).rejects.toThrow()
          await expect(payload.find({ collection, draft: true, ...as(role) })).rejects.toThrow()
        }
        for (const role of ['editor', 'admin']) expect((await payload.find({ collection, ...as(role) })).docs.length).toBeGreaterThan(0)
      }
    })
  })

  test('a changed task is updated, and a field it no longer has is emptied', async () => {
    copy.change(announcement, (task) => (task.situation = 'Sie hören eine Nachricht.'))
    await load()
    const { id } = await stored('exam-tasks', 'beispiel-hoeren-1')

    copy.change(announcement, (task) => {
      delete task.situation
      task.items[0].options[0] = 'Den Preis fragen.'
    })
    expect(counts(await load())['exam-tasks']).toEqual({ ...none, untouched: 14, updated: 1 })
    const task = await stored('exam-tasks', 'beispiel-hoeren-1')
    expect(task).toMatchObject({ edited: false, id, situation: null })
    expect((task.items as Data[])[0].options).toMatchObject([{ text: 'Den Preis fragen.' }, {}, {}])
  })

  test('a new credit on a photo reaches the task', async () => {
    await load()
    copy.change('tasks/beispiel-sprechen-2.json', (task) => (task.photo.credit.attribution = 'Somebody else'))
    expect(counts(await load())['exam-tasks']).toMatchObject({ updated: 1 })
    const { photo } = await stored('exam-tasks', 'beispiel-sprechen-2')
    expect(await payload.findByID({ collection: 'media', id: photo as number, overrideAccess: true })).toMatchObject({
      source: { attribution: 'Somebody else' },
    })
  })

  test('an edited task is kept and reported; a new version of it is an import conflict', async () => {
    await load()
    const { id } = await stored('exam-tasks', 'beispiel-hoeren-1')
    await edit(id, { title: 'Von einer Redakteurin geändert' })

    const same = await load()
    expect(counts(same)['exam-tasks']).toEqual({ ...none, untouched: 15 })
    expect(same.edited).toEqual([{ importKey: 'beispiel-hoeren-1', title: 'Von einer Redakteurin geändert' }])
    expect(formatExamImport(same)).toContain('beispiel-hoeren-1 (Von einer Redakteurin geändert)')

    copy.change(announcement, (task) => (task.level = 'B1'))
    const changed = await load()
    expect(counts(changed)['exam-tasks']).toEqual({ ...none, conflicts: 1, untouched: 14 })
    expect(changed.edited).toEqual([])
    expect(formatExamImport(changed)).toContain('import conflict')
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({
      edited: true,
      level: 'A2',
      openImportConflict: true,
      title: 'Von einer Redakteurin geändert',
    })

    // The editor sees what the bundle brings, and takes it.
    const conflict = (await openConflictOfDocument(payload, 'exam-tasks', id))!
    expect(conflict).toMatchObject({ source: 'the exam bundle', status: 'open' })
    expect(conflict.changes.map(({ path: field }) => field).sort()).toEqual(['Level', 'Title'])
    await take('exam-tasks', id)
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ edited: false, level: 'B1', title: 'Die Werkstatt braucht länger' })
  })

  async function anEditor() {
    const { id } = await payload.create({
      collection: 'users',
      data: {
        accountStatus: 'active',
        displayName: 'Exam Editor',
        email: `exam-editor-${Date.now()}@example.com`,
        password: 'a-long-enough-password',
        role: 'editor',
        uiLocale: 'en',
      } as never,
      overrideAccess: true,
    })
    return id
  }

  test('a task that left the folder is retired, not deleted, and comes back with its file', async () => {
    await load()
    const { id } = await stored('exam-tasks', 'beispiel-hoeren-1')
    const file = copy.read(announcement)
    copy.remove(announcement)

    const result = await load()
    expect(counts(result)['exam-tasks']).toEqual({ ...none, archived: 1, untouched: 14 })
    expect(formatExamImport(result)).toContain('Retired')
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ archivedByImport: true, id, lifecycleStatus: 'archived' })
    expect(counts(await load())['exam-tasks']).toEqual({ ...none, untouched: 14 })

    copy.write(announcement, file)
    expect(counts(await load())['exam-tasks']).toEqual({ ...none, untouched: 14, updated: 1 })
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ archivedByImport: false, id, lifecycleStatus: 'active' })
  })

  test('a retired task with an editor’s draft is listed as still published, on every import, until the draft is published', async () => {
    await load()
    const { id } = await stored('exam-tasks', 'beispiel-hoeren-1')
    await edit(id, { title: 'Ein Entwurf' }, 'exam-tasks', true)
    copy.remove(announcement)

    for (let time = 0; time < 2; time += 1) {
      const result = await load()
      expect(result.stillPublished).toEqual([{ importKey: 'beispiel-hoeren-1', title: 'Die Werkstatt braucht länger' }])
      const printed = formatExamImport(result)
      expect(printed).toContain(
        'No longer in the folder, but still published, because of an unpublished draft: learners get them until somebody publishes the draft, or discards it and imports again:\n' +
          '  beispiel-hoeren-1 (Die Werkstatt braucht länger)',
      )
      expect(printed).toContain('Exam tasks: 14 in the folder, 0 created, 0 updated, 14 untouched, 0 retired,')
      expect(printed).not.toContain('Retired')
      expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ _status: 'published', lifecycleStatus: 'active' })
    }

    await edit(id, { _status: 'published' }, 'exam-tasks', false)
    expect((await load()).stillPublished).toEqual([])
  })

  test('a still published task is retired by the import after the draft was discarded', async () => {
    await load()
    const { id } = await stored('exam-tasks', 'beispiel-hoeren-1')
    await edit(id, { title: 'Ein Entwurf' }, 'exam-tasks', true)
    copy.remove(announcement)
    await load()
    // As the admin area discards a draft: it publishes what is published again.
    const published = await stored('exam-tasks', 'beispiel-hoeren-1')
    await edit(id, { ...published, _status: 'published' })
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ lifecycleStatus: 'active' })

    const result = await load()
    expect(result.stillPublished).toEqual([])
    expect(formatExamImport(result)).toContain('Retired, because they are no longer in the folder:\n  beispiel-hoeren-1')
    expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ lifecycleStatus: 'archived' })
  })

  describe('forms imported again', () => {
    const form = 'forms/form-99.json'
    const replaced = 'beispiel-lesen-4'

    /** Puts another task of the same part in the place of one of the form's, and drops that one. */
    function replaceTask() {
      const task = copy.read(`tasks/${replaced}.json`)
      copy.remove(`tasks/${replaced}.json`)
      copy.write('tasks/neu.json', { ...task, key: 'neu', title: 'Ein neuer Text' })
      copy.change(form, (json) => json.tasks.splice(json.tasks.indexOf(replaced), 1, 'neu'))
    }

    test('a form whose tasks change is updated', async () => {
      await load()
      const { id } = await stored('exam-forms', 'form-99')
      replaceTask()
      expect(counts(await load())).toEqual({
        'exam-forms': { ...none, updated: 1 },
        'exam-phrases': { ...none, untouched: 4 },
        'exam-strategy-pages': { ...none, untouched: 4 },
        'exam-study-letters': { ...none, untouched: 1 },
        'exam-tasks': { ...none, archived: 1, created: 1, untouched: 14 },
      })
      expect(await stored('exam-forms', 'form-99')).toMatchObject({
        edited: false,
        id,
        tasks: await idsOf(copy.read(form).tasks),
      })
    })

    test('an edited form keeps its tasks, the dropped one too, until an editor takes the folder’s', async () => {
      await load()
      const { id } = await stored('exam-forms', 'form-99')
      const before = await idsOf(copy.read(form).tasks)
      await edit(id, { title: 'Von einer Redakteurin geändert' }, 'exam-forms')

      replaceTask()
      const result = await load()
      expect(counts(result)).toEqual({
        'exam-forms': { ...none, conflicts: 1 },
        'exam-phrases': { ...none, untouched: 4 },
        'exam-strategy-pages': { ...none, untouched: 4 },
        'exam-study-letters': { ...none, untouched: 1 },
        'exam-tasks': { ...none, archived: 1, created: 1, untouched: 14 },
      })
      expect(formatExamImport(result)).toContain('form-99 (Von einer Redakteurin geändert)')
      expect(await stored('exam-forms', 'form-99')).toMatchObject({ openImportConflict: true, tasks: before })
      expect(await stored('exam-tasks', replaced)).toMatchObject({ lifecycleStatus: 'archived' })

      await take('exam-forms', id)
      expect(await stored('exam-forms', 'form-99')).toMatchObject({
        edited: false,
        openImportConflict: false,
        tasks: await idsOf(copy.read(form).tasks),
        title: 'Beispielprüfung (Auszug)',
      })
    })

    test('a form that left the folder is retired and comes back', async () => {
      await load()
      const { id } = await stored('exam-forms', 'form-99')
      const file = copy.read(form)
      const pools = (pool: string) => {
        for (const key of file.tasks) copy.change(`tasks/${key}.json`, (task) => (task.pool = pool))
      }
      copy.remove(form)
      pools('practice')
      expect(counts(await load())['exam-forms']).toEqual({ ...none, archived: 1 })
      expect(await stored('exam-forms', 'form-99')).toMatchObject({ archivedByImport: true, id, lifecycleStatus: 'archived' })

      copy.write(form, file)
      pools('form-99')
      expect(counts(await load())['exam-forms']).toEqual({ ...none, updated: 1 })
      expect(await stored('exam-forms', 'form-99')).toMatchObject({ archivedByImport: false, id, lifecycleStatus: 'active' })
    })
  })

  test('two imports at once run one after the other', async () => {
    const [first, second] = (await Promise.all([load(), load()])).map(counts)
    const done = { 'exam-forms': { ...none, created: 1 }, 'exam-phrases': { ...none, created: 4 }, 'exam-strategy-pages': { ...none, created: 4 }, 'exam-study-letters': { ...none, created: 1 }, 'exam-tasks': { ...none, created: 15 } }
    const idle = { 'exam-forms': { ...none, untouched: 1 }, 'exam-phrases': { ...none, untouched: 4 }, 'exam-strategy-pages': { ...none, untouched: 4 }, 'exam-study-letters': { ...none, untouched: 1 }, 'exam-tasks': { ...none, untouched: 15 } }
    expect([first, second]).toEqual(expect.arrayContaining([done, idle]))
    expect((await payload.count({ collection: 'media', overrideAccess: true })).totalDocs).toBe(1)
  })

  test('a broken folder is refused before anything is written', async () => {
    copy.change('tasks/beispiel-sprechen-3.json', (task) => task.points.splice(0))
    await expect(load()).rejects.toThrow('tasks/beispiel-sprechen-3.json')
    for (const collection of ['exam-tasks', 'exam-forms', 'exam-phrases', 'media'] as const) {
      expect((await payload.count({ collection, overrideAccess: true })).totalDocs).toBe(0)
    }
  })

  const locks = async () => {
    const { drizzle } = payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: unknown[] }> } }
    const query = sql`SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`
    return (await drizzle.execute(query)).rows.length
  }

  test('an import that stops half-way releases the lock and is finished by the next one', async () => {
    const create = payload.create.bind(payload)
    let tasks = 0
    const spy = vi.spyOn(payload, 'create').mockImplementation((async (args: Parameters<Payload['create']>[0]) => {
      if (args.collection === 'exam-tasks' && (tasks += 1) > 5) {
        expect(await locks()).toBe(1)
        throw new Error('the database is gone')
      }
      return create(args as never)
    }) as never)
    await expect(load()).rejects.toThrow('the database is gone')
    spy.mockRestore()
    expect(await locks()).toBe(0)
    expect((await payload.count({ collection: 'exam-forms', overrideAccess: true })).totalDocs).toBe(0)

    expect(counts(await load())).toEqual({
      'exam-forms': { ...none, created: 1 },
      'exam-phrases': { ...none, created: 4 },
      'exam-strategy-pages': { ...none, created: 4 },
      'exam-study-letters': { ...none, created: 1 },
      'exam-tasks': { ...none, created: 10, untouched: 5 },
    })
  })

  describe('the seed', () => {
    test('loads the example, and leaves it alone the next time', async () => {
      expect(await seedExamTasks(payload)).toMatchObject({ created: 25, skipped: false, untouched: 0 })
      expect(await seedExamTasks(payload)).toMatchObject({ created: 0, skipped: false, untouched: 25 })
    })

    test('stays away during the first import of a real exam bundle, too', async () => {
      for (const file of readdirSync(path.join(copy.directory, 'tasks'))) {
        copy.change(`tasks/${file}`, (task) => Object.assign(task, { key: task.key.replace('beispiel', 'echt'), pool: 'practice' }))
      }
      copy.remove('forms')
      const create = payload.create.bind(payload)
      let seeding: ReturnType<typeof seedExamTasks> | undefined
      const spy = vi.spyOn(payload, 'create').mockImplementation((async (args: Parameters<Payload['create']>[0]) => {
        if (!seeding && args.collection === 'exam-tasks') {
          seeding = seedExamTasks(payload)
          // Time for the seed to look, while no task is stored yet.
          await new Promise((resolve) => setTimeout(resolve, 300))
        }
        return create(args as never)
      }) as never)
      await load()
      expect(await seeding).toEqual({ created: 0, skipped: true, untouched: 0 })
      spy.mockRestore()
      expect((await payload.count({ collection: 'exam-tasks', overrideAccess: true })).totalDocs).toBe(15)
    })

    test('stays away where a real exam bundle was imported, so the example never mixes with it', async () => {
      await seedExamTasks(payload)
      const task = copy.read(announcement)
      copy.remove('tasks')
      copy.remove('forms')
      mkdirSync(path.join(copy.directory, 'tasks'))
      copy.write('tasks/echt.json', { ...task, key: 'echt' })
      await load()

      expect(await seedExamTasks(payload)).toEqual({ created: 0, skipped: true, untouched: 0 })
      expect(await stored('exam-tasks', 'beispiel-hoeren-1')).toMatchObject({ lifecycleStatus: 'archived' })
      expect(await stored('exam-tasks', 'echt')).toMatchObject({ lifecycleStatus: 'active' })
    })
  })

  describe('the exam of a document (#214)', () => {
    test.each([false, true])('cannot be changed once the import wrote it (draft: %s)', async (draft) => {
      await load()
      const { id } = await stored('exam-tasks', 'beispiel-lesen-3')
      await expect(edit(id, { exam: 'lid' }, 'exam-tasks', draft)).rejects.toThrow('Exam')
      expect((await stored('exam-tasks', 'beispiel-lesen-3', true)).exam).toBe('dtz-b1')
      // Other corrections still save, and the next import creates no second copy.
      await edit(id, { exam: 'dtz-b1', title: 'Corrected' }, 'exam-tasks', draft)
      expect(counts(await load())['exam-tasks']).toMatchObject({ created: 0 })
    })

    test('can be set and changed on a document written in the admin area', async () => {
      const phrase = await payload.create({
        collection: 'exam-phrases',
        data: { english: 'Hello', example: 'Hallo!', german: 'Hallo', purpose: 'open-letter', register: 'both' } as never,
        overrideAccess: true,
      })
      expect(phrase.exam).toBe('dtz-b1')
      const changed = await payload.update({ collection: 'exam-phrases', data: { exam: 'lid' }, id: phrase.id, overrideAccess: true })
      expect(changed.exam).toBe('lid')
    })

    test('the conflict of a deleted document does not stay open once it is imported again', async () => {
      await load()
      const { id } = await stored('exam-tasks', 'beispiel-lesen-3')
      await edit(id, { title: 'Edited here' })
      copy.change('tasks/beispiel-lesen-3.json', (task) => (task.title = 'From the folder'))
      expect(counts(await load())['exam-tasks']).toMatchObject({ conflicts: 1 })
      await payload.delete({ collection: 'exam-tasks', id, overrideAccess: true })

      await load()
      await load()
      const { totalDocs } = await payload.count({ collection: 'import-conflicts', overrideAccess: true, where: { status: { equals: 'open' } } })
      expect(totalDocs).toBe(0)
    })
  })

  describe('a bundle of another exam (#214)', () => {
    const otherExam = () => {
      const other = bundleCopy()
      other.write('bundle.json', { exam: 'lid' })
      return other
    }
    /** Exam, key and lifecycle of every stored document of a collection. */
    async function held(collection: 'exam-audio' | 'exam-forms' | 'exam-phrases' | 'exam-strategy-pages' | 'exam-study-letters' | 'exam-tasks') {
      const { docs } = await payload.find({ collection, depth: 0, overrideAccess: true, pagination: false })
      return (docs as unknown as Data[]).map((doc) => ({ exam: doc.exam, importKey: doc.importKey, lifecycleStatus: doc.lifecycleStatus }))
    }
    const ofExam = async (collection: Parameters<typeof held>[0], exam: string) => (await held(collection)).filter((doc) => doc.exam === exam)

    test('is stored with its exam, beside the DTZ B1 content of the same keys', async () => {
      const first = counts(await load())
      const other = otherExam()
      const result = await loadExamBundle(payload, readExamBundle(other.directory))
      other.drop()

      expect(counts(result)).toEqual(first)
      for (const collection of ['exam-forms', 'exam-phrases', 'exam-strategy-pages', 'exam-study-letters', 'exam-tasks'] as const) {
        const dtz = await ofExam(collection, 'dtz-b1')
        const lid = await ofExam(collection, 'lid')
        expect(lid).toHaveLength(dtz.length)
        expect(lid.length).toBeGreaterThan(0)
        expect((await held(collection)).every(({ lifecycleStatus }) => lifecycleStatus === 'active')).toBe(true)
      }
      const audio = await ofExam('exam-audio', 'lid')
      expect(audio.length).toBeGreaterThan(0)
      expect(await ofExam('exam-audio', 'dtz-b1')).toHaveLength(audio.length)
      // A form holds the tasks of its own exam.
      const { docs: tasks } = await payload.find({ collection: 'exam-tasks', depth: 0, overrideAccess: true, pagination: false })
      const examOf = new Map((tasks as unknown as (Data & { id: number })[]).map(({ exam, id }) => [id, exam]))
      const { docs: forms } = await payload.find({ collection: 'exam-forms', depth: 0, overrideAccess: true })
      for (const form of forms as unknown as (Data & { tasks: number[] })[]) expect(new Set(form.tasks.map((task) => examOf.get(task)))).toEqual(new Set([form.exam]))
    })

    test('replaces only the content of its own exam', async () => {
      await load()
      const other = otherExam()
      await loadExamBundle(payload, readExamBundle(other.directory))
      other.remove('tasks/beispiel-lesen-3.json')
      other.remove('phrases')
      other.remove('strategy')
      other.removeAudio()
      other.remove('study')
      const result = await loadExamBundle(payload, readExamBundle(other.directory))
      other.drop()

      expect(counts(result)['exam-tasks']).toMatchObject({ archived: 1, created: 0, untouched: 14 })
      for (const collection of ['exam-forms', 'exam-phrases', 'exam-strategy-pages', 'exam-study-letters', 'exam-tasks'] as const) {
        expect((await ofExam(collection, 'dtz-b1')).every(({ lifecycleStatus }) => lifecycleStatus === 'active')).toBe(true)
      }
      expect((await ofExam('exam-tasks', 'lid')).filter(({ lifecycleStatus }) => lifecycleStatus === 'archived')).toHaveLength(1)
      expect(await ofExam('exam-audio', 'lid')).toEqual([])
      expect((await ofExam('exam-audio', 'dtz-b1')).length).toBeGreaterThan(0)
      // The next DTZ B1 import finds everything as it left it.
      expect(counts(await load())['exam-tasks']).toEqual({ ...none, untouched: 15 })
    })

    test('keeps an edit and its import conflict apart from the same key of the other exam', async () => {
      await load()
      const other = otherExam()
      await loadExamBundle(payload, readExamBundle(other.directory))
      const { docs } = await payload.find({ collection: 'exam-tasks', depth: 0, overrideAccess: true, where: { and: [{ importKey: { equals: 'beispiel-lesen-3' } }, { exam: { equals: 'lid' } }] } })
      await edit(docs[0].id, { title: 'Edited here' })
      other.change('tasks/beispiel-lesen-3.json', (task) => (task.title = 'From the folder'))
      const changed = await loadExamBundle(payload, readExamBundle(other.directory))
      expect(counts(changed)['exam-tasks']).toMatchObject({ conflicts: 1 })

      // A DTZ B1 import neither withdraws nor repeats the other exam's conflict.
      const dtz = await load()
      expect(dtz.edited).toEqual([])
      expect(counts(dtz)['exam-tasks']).toEqual({ ...none, untouched: 15 })
      const { docs: open } = await payload.find({ collection: 'import-conflicts', overrideAccess: true, where: { status: { equals: 'open' } } })
      expect(open).toHaveLength(1)
      expect((await openConflictOfDocument(payload, 'exam-tasks', docs[0].id))?.conflictID).toBe(open[0].id)
      const { docs: same } = await payload.find({ collection: 'exam-tasks', depth: 0, overrideAccess: true, where: { and: [{ importKey: { equals: 'beispiel-lesen-3' } }, { exam: { equals: 'dtz-b1' } }] } })
      expect(await openConflictOfDocument(payload, 'exam-tasks', same[0].id)).toBeNull()
      other.drop()
    })
  })
})
