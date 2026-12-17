// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { ItemTaskService } from './service'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Exam tasks with exam items on the screen (#139), on a real Postgres with the example's reading tasks. */
describe.skipIf(!process.env.DATABASE_URL)('exam tasks on the screen (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => ItemTaskService
  const at = (time: string) => new Date(`2026-06-${time}Z`)
  const morning = at('01T10:00:00')

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('items139'))
    api = restApi(payload)
    const { itemTaskServiceFor } = await import('./service')
    serviceOf = (account) => itemTaskServiceFor({ id: account.id }, ['lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'], async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await api.account(`items-learner-${made}`, 'learner')
    other = await api.account(`items-other-${made}`, 'learner')
  })

  test('without exam tasks there is nothing to do, and nothing to begin', async () => {
    const service = serviceOf(learner)
    expect((await service.overview(morning)).tasks).toEqual([])
    expect(await service.begin(1, 'practice', morning)).toBeNull()
    expect(await service.attempt(1, morning)).toBeNull()
    expect(await service.save(1, { 0: 'a' }, morning)).toEqual({ kind: 'gone' })
    expect(await service.finish(1, {}, morning)).toBe(false)
  })

  describe('with the example in the pool for practice', () => {
    let ids: Record<string, number>

    beforeAll(async () => {
      const copy = bundleCopy()
      for (const part of [1, 2, 4, 5]) {
        // The example's own belong to its practice exam.
        copy.write(`tasks/frei-${part}.json`, { ...copy.read(`tasks/beispiel-lesen-${part}.json`), key: `frei-${part}`, pool: 'practice' })
      }
      await loadExamBundle(payload, readExamBundle(copy.directory))
      copy.drop()
      const { docs } = await payload.find({ collection: 'exam-tasks', pagination: false })
      ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    }, 120_000)

    const begin = async (account: ApiAccount, key: string, mode: 'exam' | 'practice' = 'practice', now = morning) => {
      const id = await serviceOf(account).begin(ids[key], mode, now)
      if (id === null) throw new Error(`could not begin ${key}`)
      return id
    }

    test('only tasks for practice of these parts are offered, each with its part and topic', async () => {
      const { tasks } = await serviceOf(learner).overview(morning)
      expect(tasks.map(({ id }) => id).sort()).toEqual(['beispiel-lesen-3', 'frei-1', 'frei-2', 'frei-4', 'frei-5'].map((key) => ids[key]).sort())
      expect(tasks.find(({ id }) => id === ids['frei-2'])).toMatchObject({ part: 'lesen-2', topic: 'freizeit' })
      for (const key of ['beispiel-lesen-1', 'beispiel-hoeren-1']) expect(await serviceOf(learner).begin(ids[key], 'practice', morning)).toBeNull()
    })

    test('practice: answers are kept, and checking says what is right and why', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'beispiel-lesen-3')

      const open = await service.attempt(id, morning)
      expect(open).toMatchObject({ answers: {}, kind: 'open', mode: 'practice', msLeft: null, repetition: false })
      expect(open?.items.map(({ number, prompt }) => [number, prompt])).toEqual([
        [1, 'In der Woche gibt es kein warmes Wasser.'],
        [2, 'Was sollen die Mieter am 8. Mai machen?'],
      ])

      expect(await service.save(id, { 0: 'richtig' }, morning)).toEqual({ answers: { 0: 'richtig' }, kind: 'open', msLeft: null })
      expect(await service.save(id, { 1: 'b' }, morning)).toMatchObject({ answers: { 0: 'richtig', 1: 'b' } })
      expect((await service.attempt(id, morning))?.answers).toEqual({ 0: 'richtig', 1: 'b' })

      expect(await service.finish(id, {}, morning)).toBe(true)
      const finished = await service.attempt(id, morning)
      expect(finished).toMatchObject({
        checked: {
          0: { explanation: { german: expect.stringContaining('Nur die Heizung') }, given: 'richtig', isRight: false, right: 'falsch' },
          1: { explanation: { english: expect.stringContaining('The workers must get in') }, given: 'b', isRight: true, right: 'b' },
        },
        kind: 'finished',
      })
    })

    test('before checking, no right answer and no explanation is in anything that comes back, nor in the API', async () => {
      const service = serviceOf(learner)
      for (const key of ['frei-1', 'frei-2', 'beispiel-lesen-3', 'frei-4', 'frei-5']) {
        const { items, title } = await payload.findByID({ collection: 'exam-tasks', id: ids[key] })
        const id = await begin(learner, key)
        const given = JSON.stringify([
          await service.overview(morning),
          await service.task(ids[key], morning),
          await service.attempt(id, morning),
          await service.save(id, {}, morning),
          (await api.call('GET', 'exam-attempts?depth=3', learner)).body,
        ])
        for (const { explanation } of items ?? []) {
          expect(given).not.toContain(JSON.stringify(explanation.english).slice(1, -1))
          expect(given).not.toContain(JSON.stringify(explanation.german).slice(1, -1))
        }
        expect(given).not.toContain(title)
        expect(given).not.toMatch(/"(answer|right|results|explanation|checked|isRight)":(?!null)/)
      }
    })

    test('once checked, no answer is taken any more', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'beispiel-lesen-3')
      await service.finish(id, { 0: 'richtig' }, morning)
      expect(await service.save(id, { 0: 'falsch' }, morning)).toEqual({ kind: 'finished' })
      expect(await service.finish(id, { 0: 'falsch' }, morning)).toBe(true)
      expect(await service.attempt(id, morning)).toMatchObject({ checked: { 0: { given: 'richtig', isRight: false } } })
    })

    test('of two clicks at once one attempt begins, and one that is open goes on', async () => {
      const service = serviceOf(learner)
      const [one, two] = await Promise.all([begin(learner, 'frei-4'), begin(learner, 'frei-4')])
      expect(one).toBe(two)
      expect(await begin(learner, 'frei-4', 'exam')).toBe(one)
      expect(await service.task(ids['frei-4'], morning)).toMatchObject({ open: one })
      expect((await service.overview(morning)).open).toEqual([{ attempt: one, part: 'lesen-4' }])
      await service.finish(one, {}, morning)
      expect((await service.overview(morning)).open).toEqual([])
    })

    test('two windows answering different items at once lose nothing', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'frei-1')
      await Promise.all([service.save(id, { 0: 'a' }, morning), service.save(id, { 1: 'b' }, morning), service.save(id, { 2: 'c' }, morning)])
      expect((await service.attempt(id, morning))?.answers).toEqual({ 0: 'a', 1: 'b', 2: 'c' })
    })

    test('nobody sees or changes the attempt of another', async () => {
      const id = await begin(learner, 'beispiel-lesen-3')
      const stranger = serviceOf(other)
      expect(await stranger.attempt(id, morning)).toBeNull()
      expect(await stranger.save(id, { 0: 'richtig' }, morning)).toEqual({ kind: 'gone' })
      expect(await stranger.finish(id, {}, morning)).toBe(false)
      expect((await api.call('GET', 'exam-attempts', other)).body.docs).toEqual([])
      expect((await api.call('PATCH', `exam-attempts/${id}`, learner, { deadline: null })).status).toBe(403)
      expect(await serviceOf(learner).attempt(id, morning)).toMatchObject({ answers: {}, kind: 'open' })
    })
  })
})
