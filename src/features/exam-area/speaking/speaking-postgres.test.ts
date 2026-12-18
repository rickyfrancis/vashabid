// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { SpeakingService } from './service'

/** Speaking practice (#136) on a real Postgres, with the example's tasks. */
describe.skipIf(!process.env.DATABASE_URL)('speaking practice (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let serviceOf: (account: ApiAccount) => SpeakingService
  const mediaDirBefore = process.env.MEDIA_DIR
  const june = (day: number) => new Date(`2026-06-0${day}T10:00:00Z`)

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-speaking-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('speaking136'))
    api = restApi(payload)
    learner = await api.account('speaking-learner', 'learner')
    other = await api.account('speaking-other', 'learner')
    const { speakingServiceFor } = await import('./service')
    serviceOf = (account) => speakingServiceFor({ id: account.id }, async () => payload)
  }, 180_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  test('without exam tasks there is nothing to do, and no task to open', async () => {
    expect(await serviceOf(learner).tasks()).toEqual([])
    expect(await serviceOf(learner).open(1)).toBeNull()
    expect(await serviceOf(learner).possibleAnswers(1, '1A')).toBeNull()
    expect(await serviceOf(learner).finish(1, june(1))).toBe(false)
  })

  describe('with the example in the pool for practice', () => {
    let ids: Record<string, number>

    beforeAll(async () => {
      const copy = bundleCopy()
      for (const part of [1, 3]) {
        // The example's own belong to its practice exam.
        copy.write(`tasks/frei-${part}.json`, { ...copy.read(`tasks/beispiel-sprechen-${part}.json`), key: `frei-${part}`, pool: 'practice' })
      }
        // This one's own tasks of Teil 1 and 3 for practice (`frei-1`, `frei-3`) are the only ones.
      copy.remove('tasks/beispiel-sprechen-1-praxis.json')
      copy.remove('tasks/beispiel-sprechen-3-praxis.json')
      await loadExamBundle(payload, readExamBundle(copy.directory))
      copy.drop()
      const { docs } = await payload.find({ collection: 'exam-tasks', pagination: false })
      ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    }, 120_000)

    test('only speaking tasks for practice are offered: nobody sees one of a practice exam early', async () => {
      const tasks = await serviceOf(learner).tasks()

      expect(tasks.map(({ id }) => id).sort()).toEqual([ids['beispiel-sprechen-2'], ids['frei-1'], ids['frei-3']].sort())
      for (const key of ['beispiel-sprechen-1', 'beispiel-hoeren-1']) {
        expect(await serviceOf(learner).open(ids[key])).toBeNull()
        expect(await serviceOf(learner).possibleAnswers(ids[key], '1A')).toBeNull()
        expect(await serviceOf(learner).finish(ids[key], june(1))).toBe(false)
      }
    })

    test('a task opens with its sheet and what the examiner says, but not with possible answers', async () => {
      const service = serviceOf(learner)

      const one = await service.open(ids['frei-1'])
      expect(one).toMatchObject({ part: 'sprechen-1', photo: null, topic: 'person' })
      expect(one?.points).toContain('Wohnort')
      expect(one?.examiner['1A']).toEqual(['Würden Sie sich bitte vorstellen? Erzählen Sie uns etwas über sich. Die Wörter auf dem Blatt helfen Ihnen.'])
      expect(one?.examiner['1B']).toHaveLength(1)
      expect(JSON.stringify(one)).not.toContain('Elif')

      const two = await service.open(ids['beispiel-sprechen-2'])
      expect(two?.photo).toMatchObject({ credit: { attribution: 'Vashabid', licenseName: 'CC0 1.0' } })
      expect(two?.photo?.width).toBeGreaterThan(0)
      expect(JSON.stringify(two)).not.toContain('Äpfel')

      const three = await service.open(ids['frei-3'])
      expect(three?.situation).toContain('Fest im Hof')
      expect(three?.points).toHaveLength(5)
    })

    test('possible answers come when somebody asks, for one step', async () => {
      const answers = await serviceOf(learner).possibleAnswers(ids['frei-1'], '1B')
      expect(answers).toHaveLength(1)
      expect(answers?.[0]).toContain('Kontakt mit den Menschen')
      expect(await serviceOf(learner).possibleAnswers(ids['frei-3'], '3')).toHaveLength(3)
      expect(await serviceOf(learner).possibleAnswers(ids['frei-1'], 'nonsense')).toBeNull()
    })

    test('a finished task is kept once a day, for this learner only, and goes to the end of the list', async () => {
      const first = (await serviceOf(learner).tasks())[0]

      expect(await Promise.all([1, 1, 1].map((day) => serviceOf(learner).finish(first.id, june(day))))).toEqual([true, true, true])
      expect(await serviceOf(learner).finish(first.id, june(2))).toBe(true)

      const after = await serviceOf(learner).tasks()
      expect(after.at(-1)).toMatchObject({ id: first.id, timesDone: 2 })
      expect(after.slice(0, -1).map(({ timesDone }) => timesDone)).toEqual([0, 0])
      expect((await serviceOf(other).tasks()).every(({ timesDone }) => timesDone === 0)).toBe(true)
    })

    test('the API shows attempts to their learner only, and lets nobody but the server write them', async () => {
      expect((await api.call('GET', 'exam-attempts', learner)).body.docs).toHaveLength(2)
      expect((await api.call('GET', 'exam-attempts', other)).body.docs).toEqual([])
      expect((await api.call('GET', 'exam-attempts', null)).status).toBe(403)
      const [{ id }] = (await api.call('GET', 'exam-attempts', learner)).body.docs
      expect((await api.call('POST', 'exam-attempts', learner, { day: '2026-06-01', kind: 'paper' })).status).toBe(403)
      expect((await api.call('PATCH', `exam-attempts/${id}`, learner, { day: '2026-06-01' })).status).toBe(403)
      expect((await api.call('DELETE', `exam-attempts/${id}`, learner)).status).toBe(403)
    }, 30_000)
  })
})
