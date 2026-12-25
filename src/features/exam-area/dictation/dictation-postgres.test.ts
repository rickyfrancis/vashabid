// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi } from '@/test/rest-api'
import type { ListeningService } from '../listening/service'
import type { DictationService } from './service'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Dictation (#146) on a real Postgres: only sentences of practice tasks the learner has checked, never before. */
describe.skipIf(!process.env.DATABASE_URL)('dictation (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let dictation: DictationService
  /** A service reads the audio once: after an import, a new one. */
  let fresh: () => DictationService
  let freshListening: () => ListeningService
  let others: DictationService
  let listening: ListeningService
  let ids: Record<string, number>
  let media: string
  let sentences: Record<string, string[]>
  const mediaDirBefore = process.env.MEDIA_DIR
  const now = new Date('2026-06-01T10:00:00Z')
  let bundle: ReturnType<typeof bundleCopy>

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-dictation-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('dictation146'))
    const api = restApi(payload)
    const [learner, someoneElse] = [await api.account('dictation-learner', 'learner'), await api.account('dictation-other', 'learner')]
    bundle = bundleCopy()
    await loadExamBundle(payload, readExamBundle(bundle.directory))
    const { docs } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, pagination: false })
    ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    const manifest = bundle.read('audio/manifest.json')
    sentences = Object.fromEntries(Object.entries(manifest.tasks as Record<string, { sentences: { text: string }[] }>).map(([key, { sentences: each }]) => [key, each.map(({ text }) => text)]))
    const { dictationServiceFor } = await import('./service')
    const { listeningServiceFor } = await import('../listening/service')
    fresh = () => dictationServiceFor({ id: learner.id }, async () => payload)
    dictation = fresh()
    others = dictationServiceFor({ id: someoneElse.id }, async () => payload)
    listening = listeningServiceFor({ id: learner.id }, async () => payload)
    freshListening = () => listeningServiceFor({ id: learner.id }, async () => payload)
  }, 240_000)
  afterAll(async () => {
    await close?.()
    bundle?.drop()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  const checkTask = async (key: string, at = now) => {
    const id = await listening.items.begin(ids[key], 'practice', at)
    await listening.items.finish(id, {}, at)
  }

  test('before a task is checked, it has no dictation: no list, no page, no sound, no check', async () => {
    expect(await dictation.tasks(now)).toEqual([])
    expect(await dictation.task(ids['beispiel-hoeren-1'], now)).toBeNull()
    expect(await dictation.clip(ids['beispiel-hoeren-1'], 0, now)).toBeNull()
    expect(await dictation.check(ids['beispiel-hoeren-1'], 0, 'Ab zehn Uhr', now)).toBeNull()
  })

  test('once checked, its sentences are there, each with its clip, but not their words', async () => {
    await checkTask('beispiel-hoeren-1')
    await checkTask('beispiel-hoeren-2')
    // Not part 1 or 2.
    await checkTask('beispiel-hoeren-3')

    expect((await dictation.tasks(now)).map(({ id, part, sentences: count }) => [id, part, count]).sort()).toEqual(
      [
        [ids['beispiel-hoeren-1'], 'hoeren-1', sentences['beispiel-hoeren-1'].length],
        [ids['beispiel-hoeren-2'], 'hoeren-2', sentences['beispiel-hoeren-2'].length],
      ].sort(),
    )
    const page = await dictation.task(ids['beispiel-hoeren-1'], now)
    expect(page?.sentences.map(({ checked, index }) => [index, checked])).toEqual(sentences['beispiel-hoeren-1'].map((_, index) => [index, null]))
    const text = JSON.stringify(page)
    for (const sentence of sentences['beispiel-hoeren-1']) expect(text).not.toContain(sentence.slice(0, 20))
    expect((await dictation.clip(ids['beispiel-hoeren-1'], 1, now))?.length).toBeGreaterThan(1000)
    expect(await dictation.clip(ids['beispiel-hoeren-1'], 9, now)).toBeNull()
    expect(await dictation.task(ids['beispiel-hoeren-3'], now)).toBeNull()
  })

  test('a task of a practice exam never has dictation, also one that was checked before it became one', async () => {
    const id = ids['beispiel-hoeren-2']
    await payload.update({ collection: 'exam-tasks', data: { pool: 'form-99' }, id, overrideAccess: true })
    try {
      expect(await dictation.task(id, now)).toBeNull()
      expect(await dictation.clip(id, 0, now)).toBeNull()
      expect(await dictation.check(id, 0, 'x', now)).toBeNull()
      expect((await dictation.tasks(now)).map((task) => task.id)).not.toContain(id)
    } finally {
      await payload.update({ collection: 'exam-tasks', data: { pool: 'practice' }, id, overrideAccess: true })
    }
  })

  test('a check says word by word what was right, with the sentence, and is kept', async () => {
    const [first] = sentences['beispiel-hoeren-1']
    const wrong = await dictation.check(ids['beispiel-hoeren-1'], 0, 'Ganz anders.', now)
    expect(wrong).toMatchObject({ isRight: false, sentence: first })

    // The first word in small letters is only a hint; a noun so would be a mistake (#166).
    const given = first[0].toLowerCase() + first.slice(1)
    const right = await dictation.check(ids['beispiel-hoeren-1'], 0, given, now)
    expect(right).toMatchObject({ isRight: true, sentence: first })
    expect(right?.words.some(({ mark }) => mark === 'hint')).toBe(true)

    const page = await dictation.task(ids['beispiel-hoeren-1'], now)
    expect(page?.sentences[0].checked).toMatchObject({ given, isRight: true, sentence: first })
    expect((await dictation.tasks(now)).find(({ id }) => id === ids['beispiel-hoeren-1'])).toMatchObject({ right: 1 })
    const { docs } = await payload.find({ collection: 'exam-dictations', overrideAccess: true, pagination: false, sort: 'createdAt' })
    expect(docs.map(({ given, isRight, sentence }) => [sentence, given, isRight])).toEqual([[0, 'Ganz anders.', false], [0, given, true]])
  })

  test('a check kept before nouns counted is judged as today, alike in the list and on the page (#166)', async () => {
    const [first] = sentences['beispiel-hoeren-1']
    const { checkDictation } = await import('./check')
    const { sha256 } = await import('@/lib/exam-audio/manifest')
    // All in small letters, which was right before #166 and kept so.
    const given = first.toLowerCase()
    expect(checkDictation(first, given).isRight).toBe(false)
    const { id: learner } = (await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: 'dictation-learner@example.com' } } })).docs[0]
    await payload.create({
      collection: 'exam-dictations',
      data: { exam: 'dtz-b1', given, isRight: true, learner, sentence: 0, sentenceHash: sha256(first), task: ids['beispiel-hoeren-1'] },
      overrideAccess: true,
    })
    const page = await dictation.task(ids['beispiel-hoeren-1'], now)
    expect(page?.sentences[0].checked).toMatchObject({ given, isRight: false })
    expect((await dictation.tasks(now)).find(({ id }) => id === ids['beispiel-hoeren-1'])).toMatchObject({ right: 0 })
  })

  test('a check stays with its sentence when a clip that failed is imported later, and goes when its sentence is another', async () => {
    const key = 'beispiel-hoeren-2'
    const id = ids[key]
    const imported = async (change: (manifest: { tasks: Record<string, { sentences: { check: { passed: boolean }; text: string }[] }> }) => void) => {
      bundle.change('audio/manifest.json', change)
      await loadExamBundle(payload, readExamBundle(bundle.directory))
      dictation = fresh()
    }
    const [first, second] = sentences[key]

    await imported((manifest) => {
      manifest.tasks[key].sentences[0].check.passed = false
    })
    const without = await dictation.task(id, now)
    expect(without?.sentences.map(({ index, number }) => [index, number])).toEqual([[1, 1], [2, 2]])
    expect(await dictation.check(id, 0, first, now)).toBeNull()
    expect(await dictation.check(id, 1, second, now)).toMatchObject({ isRight: true, sentence: second })

    await imported((manifest) => {
      manifest.tasks[key].sentences[0].check.passed = true
    })
    const all = await dictation.task(id, now)
    expect(all?.sentences.map(({ checked, index }) => [index, checked?.sentence ?? null])).toEqual([[0, null], [1, second], [2, null]])
    expect((await dictation.clip(id, 1, now))?.length).toBeGreaterThan(1000)

    // Another sentence in its place: the old check is not shown for it.
    await imported((manifest) => {
      manifest.tasks[key].sentences[1].text = 'Der Zug fährt heute von Gleis 5.'
    })
    expect((await dictation.task(id, now))?.sentences[1].checked).toBeNull()
    expect((await dictation.tasks(now)).find((task) => task.id === id)).toMatchObject({ right: 0 })
    await imported((manifest) => {
      manifest.tasks[key].sentences[1].text = second
    })
  })

  test('a sentence that is not there, or a text that is not one, is not checked', async () => {
    for (const [sentence, given] of [[7, 'x'], [-1, 'x'], [0.5, 'x'], ['0', 'x'], [0, 5], [0, 'x'.repeat(401)]] as const) {
      expect(await dictation.check(ids['beispiel-hoeren-1'], sentence, given, now)).toBeNull()
    }
  })

  test('a task with dictations can be deleted, and its dictations go with it', async () => {
    const original = await payload.findByID({ collection: 'exam-tasks', id: ids['beispiel-hoeren-1'], overrideAccess: true })
    const withoutIds = JSON.parse(JSON.stringify(original), (key, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(key) ? undefined : value))
    const copy = await payload.create({ collection: 'exam-tasks', data: { ...withoutIds, pool: 'practice' }, overrideAccess: true })
    const withCopy = freshListening()
    const id = await withCopy.items.begin(copy.id, 'practice', now)
    await withCopy.items.finish(id, {}, now)
    const [first] = sentences['beispiel-hoeren-1']
    expect(await fresh().check(copy.id, 0, first, now)).toMatchObject({ isRight: true })

    await payload.delete({ collection: 'exam-tasks', id: copy.id, overrideAccess: true })
    const { totalDocs } = await payload.count({ collection: 'exam-dictations', overrideAccess: true, where: { task: { equals: copy.id } } })
    expect(totalDocs).toBe(0)
    expect((await payload.count({ collection: 'exam-dictations', overrideAccess: true })).totalDocs).toBeGreaterThan(0)
  })

  test('a check or a clip reads the audio once and the checks of its own task only', async () => {
    const find = vi.spyOn(payload, 'find')
    try {
      const service = fresh()
      await service.clip(ids['beispiel-hoeren-1'], 0, now)
      await service.check(ids['beispiel-hoeren-1'], 0, 'x', now)
      const of = (collection: string) => find.mock.calls.filter(([{ collection: read }]) => read === collection)
      expect(of('exam-audio')).toHaveLength(1)
      expect(of('exam-dictations')).toHaveLength(0)
    } finally {
      find.mockRestore()
    }
  })

  test("nobody hears or sees another learner's dictation", async () => {
    expect(await others.tasks(now)).toEqual([])
    expect(await others.task(ids['beispiel-hoeren-1'], now)).toBeNull()
    expect(await others.clip(ids['beispiel-hoeren-1'], 0, now)).toBeNull()
  })
})
