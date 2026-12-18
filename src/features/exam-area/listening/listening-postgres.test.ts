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
import type { ListeningService } from './service'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Listening practice (#146) on a real Postgres: what the pages of a listening task get, and the audio. */
describe.skipIf(!process.env.DATABASE_URL)('listening practice (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let service: ListeningService
  let listeningServiceFor: typeof import('./service').listeningServiceFor
  let learnerId: number
  let other: ListeningService
  let ids: Record<string, number>
  let media: string
  const mediaDirBefore = process.env.MEDIA_DIR
  const now = new Date('2026-06-01T10:00:00Z')
  const seconds = (key: string) => bundle.read('audio/manifest.json').tasks[key].recording.seconds as number
  let bundle: ReturnType<typeof bundleCopy>

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-listening-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('listening146'))
    const api = restApi(payload)
    const [learner, someoneElse] = [await api.account('listening-learner', 'learner'), await api.account('listening-other', 'learner')]
    bundle = bundleCopy()
    // Hören 4 belongs to the example's practice exam: a copy for practice, with the same audio.
    bundle.write('tasks/frei-hoeren-4.json', { ...bundle.read('tasks/beispiel-hoeren-4.json'), key: 'frei-hoeren-4', pool: 'practice' })
    // A task whose explanation quotes what is said, and one without audio.
    bundle.change('tasks/beispiel-hoeren-1.json', (task) => {
      task.items[0].explanation.german = 'Sie sagt: „ab zehn Uhr“. Der Preis bleibt gleich.'
    })
    const second = bundle.read('tasks/beispiel-hoeren-2.json')
    const turns = second.transcript.turns.map((turn: { text: string }, index: number) => (index === 0 ? { ...turn, text: `${turn.text} Und noch etwas.` } : turn))
    bundle.write('tasks/ohne-ton.json', { ...second, key: 'ohne-ton', transcript: { ...second.transcript, turns } })
    bundle.change('audio/manifest.json', (manifest) => {
      manifest.tasks['frei-hoeren-4'] = manifest.tasks['beispiel-hoeren-4']
    })
    await loadExamBundle(payload, readExamBundle(bundle.directory))
    const { docs } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, pagination: false })
    ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    ;({ listeningServiceFor } = await import('./service'))
    learnerId = learner.id
    service = listeningServiceFor({ id: learner.id }, async () => payload)
    other = listeningServiceFor({ id: someoneElse.id }, async () => payload)
  }, 240_000)
  afterAll(async () => {
    await close?.()
    bundle?.drop()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  const begin = async (key: string, mode: 'exam' | 'practice', at = now) => {
    const id = await service.items.begin(ids[key], mode, at)
    if (id === null) throw new Error(`could not begin ${key}`)
    return id
  }

  test('offers the listening tasks for practice that have audio, and no other', async () => {
    const { tasks } = await service.items.overview(now)

    expect(tasks.map(({ id }) => id).toSorted()).toEqual(['beispiel-hoeren-1', 'beispiel-hoeren-2', 'beispiel-hoeren-3', 'frei-hoeren-4'].map((key) => ids[key]).toSorted())
    expect(await service.items.task(ids['ohne-ton'], now)).toBeNull()
    expect(await service.items.begin(ids['ohne-ton'], 'practice', now)).toBeNull()
    expect(await service.items.task(ids['beispiel-lesen-3'], now)).toBeNull()
  })

  test('in practice the recording can be had again and again', async () => {
    const id = await begin('beispiel-hoeren-2', 'practice')
    const view = await service.attempt(id, now)

    expect(view).toMatchObject({ kind: 'open', mode: 'practice', msLeft: null, part: 'hoeren-2', played: false, recording: { seconds: seconds('beispiel-hoeren-2') } })
    await service.played(id, now)
    expect((await service.recording(id, now))?.length).toBeGreaterThan(10_000)
    expect((await service.recording(id, now))?.length).toBeGreaterThan(10_000)
  })

  test('under exam conditions the server holds reading time, recording and answering time, and the recording plays once', async () => {
    const id = await begin('beispiel-hoeren-3', 'exam')
    const total = 20_000 + Math.round(seconds('beispiel-hoeren-3') * 1000) + 20_000

    expect(await service.attempt(id, now)).toMatchObject({ kind: 'open', msLeft: total, played: false, readingMsLeft: 20_000 })
    expect(await service.attempt(id, new Date(now.getTime() + 5000))).toMatchObject({ readingMsLeft: 15_000 })
    // Loaded before it is played.
    expect(await service.recording(id, now)).not.toBeNull()

    await service.played(id, new Date(now.getTime() + 21_000))
    expect(await service.attempt(id, new Date(now.getTime() + 30_000))).toMatchObject({ played: true, readingMsLeft: 0 })
    expect(await service.recording(id, new Date(now.getTime() + 30_000))).toBeNull()

    // After its end it can be heard again, with the result.
    const end = new Date(now.getTime() + total + 6000)
    expect(await service.attempt(id, end)).toMatchObject({ kind: 'finished', timeUp: true })
    expect(await service.recording(id, end)).not.toBeNull()
  })

  test('before checking nothing tells the answer: no right answer, explanation or transcript', async () => {
    for (const key of ['beispiel-hoeren-1', 'beispiel-hoeren-2', 'beispiel-hoeren-3', 'frei-hoeren-4']) {
      const { items, title, transcript } = await payload.findByID({ collection: 'exam-tasks', id: ids[key], overrideAccess: true })
      const view = JSON.stringify(await service.attempt(await begin(key, 'practice', new Date('2026-06-02T10:00:00Z')), new Date('2026-06-02T10:00:00Z')))
      for (const { explanation } of items ?? []) {
        for (const text of [explanation.english, explanation.german]) expect(view).not.toContain(JSON.stringify(text).slice(1, -1).slice(0, 40))
      }
      for (const { text } of transcript?.turns ?? []) expect(view).not.toContain(text.slice(0, 40))
      expect(view).not.toContain(title)
      expect(view).not.toMatch(/"(answer|right|results|explanation|checked|isRight|proves|transcript|turns)":/)
    }
  })

  test('Hören 4 shows its statements and the example solved', async () => {
    const view = await service.attempt(await begin('frei-hoeren-4', 'practice', new Date('2026-06-03T10:00:00Z')), new Date('2026-06-03T10:00:00Z'))

    expect(view).toMatchObject({ example: { statement: bundle.read('tasks/frei-hoeren-4.json').example.answer }, statements: bundle.read('tasks/frei-hoeren-4.json').statements })
    expect(view?.items.map(({ prompt, type }) => [prompt, type])).toEqual([['Person 1', 'match'], ['Person 2', 'match'], ['Person 3', 'match']])
  })

  test('after checking: right or wrong, why, and the transcript with its speakers and the proving passage marked', async () => {
    const id = await begin('beispiel-hoeren-1', 'practice', new Date('2026-06-04T10:00:00Z'))
    await service.items.finish(id, { 0: { answer: 'c', at: 1 } }, new Date('2026-06-04T10:01:00Z'))
    const view = await service.attempt(id, new Date('2026-06-04T10:01:00Z'))
    if (view?.kind !== 'finished') throw new Error('not finished')

    expect(view.checked[0]).toMatchObject({ given: 'c', isRight: true, right: 'c' })
    expect(view.transcript.place).toBe('Nachricht auf dem Anrufbeantworter, aus einer Fahrradwerkstatt')
    expect(view.transcript.turns[0].speaker).toBe('Mitarbeiterin der Werkstatt')
    expect(view.transcript.turns[0].pieces.filter(({ proves }) => proves).map(({ text }) => text)).toEqual(['ab zehn Uhr'])
    expect(view.dictation).toBe(true)
  })

  test('the audio is that of the transcript: a task changed since has none, a copy with the same transcript has it', async () => {
    const original = await payload.findByID({ collection: 'exam-tasks', id: ids['beispiel-hoeren-4'], overrideAccess: true })
    // As an editor would make it: the same, without what only the stored one has.
    const withoutIds = JSON.parse(JSON.stringify(original), (key, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(key) ? undefined : value))
    const copy = await payload.create({ collection: 'exam-tasks', data: { ...withoutIds, pool: 'practice' }, overrideAccess: true })
    const changed = await payload.findByID({ collection: 'exam-tasks', id: ids['beispiel-hoeren-3'], overrideAccess: true })
    const turns = changed.transcript!.turns!.map((turn, index) => (index === 0 ? { ...turn, text: `${turn.text} Noch etwas.` } : turn))
    await payload.update({ collection: 'exam-tasks', data: { transcript: { ...changed.transcript, turns } }, id: ids['beispiel-hoeren-3'], overrideAccess: true })
    try {
      const fresh = listeningServiceFor({ id: learnerId }, async () => payload)
      const offered = (await fresh.items.overview(now)).tasks.map(({ id }) => id)
      expect(offered).toContain(copy.id)
      expect(offered).not.toContain(ids['beispiel-hoeren-3'])
      expect(await fresh.recordingSeconds(copy.id)).toBe(seconds('beispiel-hoeren-4'))
    } finally {
      await payload.delete({ collection: 'exam-tasks', id: copy.id, overrideAccess: true })
      await payload.update({ collection: 'exam-tasks', data: { transcript: changed.transcript }, id: ids['beispiel-hoeren-3'], overrideAccess: true })
    }
  })

  test('a result stays when the audio is gone, without the recording; a hand-in coming then is kept', async () => {
    const key = 'beispiel-hoeren-2'
    const fresh = () => listeningServiceFor({ id: learnerId }, async () => payload)
    const before = fresh()
    const done = await before.items.begin(ids[key], 'practice', now)
    await before.items.finish(done, {}, now)
    const open = await before.items.begin(ids[key], 'practice', now)
    const task = await payload.findByID({ collection: 'exam-tasks', id: ids[key], overrideAccess: true })
    const turns = task.transcript!.turns!.map((turn, index) => (index === 0 ? { ...turn, text: `${turn.text} Noch etwas.` } : turn))
    await payload.update({ collection: 'exam-tasks', data: { transcript: { ...task.transcript, turns } }, id: ids[key], overrideAccess: true })
    try {
      const after = fresh()
      expect(await after.attempt(done, now)).toMatchObject({ kind: 'finished', recording: null, transcript: { turns: expect.any(Array) } })
      expect(await after.recording(done, now)).toBeNull()
      expect(await after.items.finish(open, { 0: { answer: 'a', at: 1 } }, now)).toBe(true)
      expect(await after.result(open, now)).toMatchObject({ attempt: { answers: { 0: 'a' }, kind: 'finished', recording: null } })
    } finally {
      await payload.update({ collection: 'exam-tasks', data: { transcript: task.transcript }, id: ids[key], overrideAccess: true })
    }
  })

  test("nobody hears or sees another learner's attempt", async () => {
    const id = await begin('frei-hoeren-4', 'practice', new Date('2026-06-05T10:00:00Z'))

    expect(await other.attempt(id, now)).toBeNull()
    expect(await other.recording(id, now)).toBeNull()
    await other.played(id, now)
    expect(await service.attempt(id, now)).toMatchObject({ played: false })
  })
})
