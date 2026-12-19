// @vitest-environment node
import { inspect } from 'node:util'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { kindOf } from '@/lib/error-kind'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { Changes, GivenAnswers } from './rules'
import type { ItemTaskService } from './service'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Answers as a page sends them, given at that time. */
const given = (answers: GivenAnswers, at: Date): Changes =>
  Object.fromEntries(Object.entries(answers).map(([item, answer]) => [item, { answer, at: at.getTime() }]))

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
    expect(await service.suggestion(morning)).toBeNull()
    expect(await service.begin(1, 'practice', morning)).toBeNull()
    expect(await service.attempt(1, morning)).toBeNull()
    expect(await service.save(1, given({ 0: 'a' }, morning), morning)).toEqual({ kind: 'gone' })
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

    test('handing an attempt in tells that its task is finished, once, and saving does not (#170)', async () => {
      const finished = vi.fn(async () => {})
      const { itemTaskServiceFor } = await import('./service')
      const service = itemTaskServiceFor({ id: learner.id }, ['lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'], async () => payload, undefined, finished)
      const id = await begin(learner, 'frei-1')
      await service.save(id, given({ 0: 'a' }, morning), morning)
      expect(finished).not.toHaveBeenCalled()
      await service.finish(id, {}, morning)
      expect(finished).toHaveBeenCalledExactlyOnceWith(ids['frei-1'], morning)
      await service.finish(id, {}, morning)
      expect(finished).toHaveBeenCalledOnce()
    })

    test('only the learner’s own hand-in with an answer tells it: not an empty one, nor one that the end of the time made (#170)', async () => {
      const finished = vi.fn(async () => {})
      const { itemTaskServiceFor } = await import('./service')
      const service = itemTaskServiceFor({ id: learner.id }, ['lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'], async () => payload, undefined, finished)

      // Begun under exam conditions, left alone, and looked at the next day: handed in by the clock, not by the learner.
      const unanswered = await begin(learner, 'frei-4', 'exam')
      await service.overview(at('02T09:00:00'))
      const answered = await begin(learner, 'frei-5', 'exam')
      await service.save(answered, given({ 0: 'a' }, morning), morning)
      expect(await service.attempt(answered, at('01T11:30:00'))).toMatchObject({ kind: 'finished' })
      // Handed in by the learner without any answer.
      await service.finish(await begin(learner, 'frei-1'), {}, morning)
      expect(await service.attempt(unanswered, at('02T09:00:00'))).toMatchObject({ kind: 'finished' })
      expect(finished).not.toHaveBeenCalled()

      const own = await begin(learner, 'frei-2')
      await service.finish(own, given({ 0: 'a' }, morning), morning)
      expect(finished).toHaveBeenCalledExactlyOnceWith(ids['frei-2'], morning)
    })

    test('a hand-in that reaches the server at or after the deadline is the clock’s, and tells nothing (#170)', async () => {
      const finished = vi.fn(async () => {})
      const { itemTaskServiceFor } = await import('./service')
      const service = itemTaskServiceFor({ id: learner.id }, ['lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'], async () => payload, undefined, finished)

      // Seven minutes under exam conditions: the page's own request at the end of them, with an answer.
      const late = await begin(learner, 'frei-4', 'exam')
      await service.save(late, given({ 0: 'richtig' }, morning), morning)
      expect(await service.finish(late, {}, at('01T10:07:00'))).toBe(true)
      expect(finished).not.toHaveBeenCalled()

      const inTime = await begin(learner, 'frei-4', 'exam')
      await service.save(inTime, given({ 0: 'richtig' }, morning), morning)
      await service.finish(inTime, {}, at('01T10:06:00'))
      expect(finished).toHaveBeenCalledExactlyOnceWith(ids['frei-4'], at('01T10:06:00'))
    })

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
      expect(open).toMatchObject({ answers: {}, isWhole: true, kind: 'open', mode: 'practice', msLeft: null, repetition: false })
      expect(open?.items.map(({ number, prompt }) => [number, prompt])).toEqual([
        [1, 'In der Woche gibt es kein warmes Wasser.'],
        [2, 'Was sollen die Mieter am 8. Mai machen?'],
      ])

      expect(await service.save(id, given({ 0: 'richtig' }, morning), morning)).toEqual({
        answeredAt: { 0: morning.getTime() },
        answers: { 0: 'richtig' },
        kind: 'open',
        msLeft: null,
        now: morning.getTime(),
      })
      expect(await service.save(id, given({ 1: 'b' }, morning), morning)).toMatchObject({ answers: { 0: 'richtig', 1: 'b' } })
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

    test('a checked item that names a published grammar topic links to it, while it is not retired (#147)', async () => {
      const words = { detail: 0, format: 0, mode: 'normal', style: '', text: 'Erklärt.', type: 'text', version: 1 }
      const explained = { root: { children: [{ children: [words], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }], direction: null, format: '', indent: 0, type: 'root', version: 1 } }
      const topic = (importKey: string, slug: string, published: boolean) =>
        payload.create({
          collection: 'grammar-topics',
          data: { _status: published ? 'published' : 'draft', cefrLevel: 'B1', english: { explanations: [{ explanation: explained }] }, englishTitle: slug, importKey, lifecycleStatus: 'active', name: 'Nebensätze', order: 1, slug, summary: 'Erklärt.' } as never,
          draft: !published,
        })
      const linked = await topic('subordinate-clauses', 'nebensaetze', true)
      await topic('perfekt-haben', 'perfekt-mit-haben', false)

      const service = serviceOf(learner)
      const id = await begin(learner, 'frei-5')
      expect(JSON.stringify(await service.attempt(id, morning))).not.toContain('nebensaetze')
      await service.finish(id, {}, morning)
      const finished = await service.attempt(id, morning)
      if (finished?.kind !== 'finished') throw new Error('not finished')
      // Items 2 and 5 name it; item 3 names a topic that is not published, item 1 none.
      expect(Object.values(finished.checked).map(({ topic }) => topic)).toEqual([
        null,
        { name: 'Nebensätze', slug: 'nebensaetze' },
        null,
        null,
        { name: 'Nebensätze', slug: 'nebensaetze' },
        null,
      ])

      // Published but retired: learners no longer read it, so nothing links to it.
      await payload.update({ collection: 'grammar-topics', data: { lifecycleStatus: 'archived' } as never, id: linked.id, overrideAccess: true })
      const later = await service.attempt(id, morning)
      if (later?.kind !== 'finished') throw new Error('not finished')
      expect(Object.values(later.checked).map(({ topic }) => topic)).toEqual([null, null, null, null, null, null])
    })

    test('of two windows the answer given last counts, in whatever order they arrive', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'frei-1')
      const [first, second, third] = ['01T10:00:01', '01T10:00:02', '01T10:00:03'].map(at)
      const now = at('01T10:01:00')
      await service.save(id, given({ 0: 'b', 1: 'a' }, second), now)
      expect(await service.save(id, given({ 0: 'a', 2: 'c' }, first), now)).toMatchObject({
        answeredAt: { 0: second.getTime(), 1: second.getTime(), 2: first.getTime() },
        answers: { 0: 'b', 1: 'a', 2: 'c' },
      })
      // Emptied: what was there before does not come back.
      await service.save(id, given({ 1: null }, third), now)
      await service.save(id, given({ 1: 'a' }, second), now)
      expect(await service.attempt(id, now)).toMatchObject({ answeredAt: { 1: third.getTime() }, answers: { 0: 'b', 1: null, 2: 'c' } })
      await service.finish(id, given({ 0: 'a', 2: 'b' }, third), now)
      await service.save(id, given({ 0: 'b' }, at('01T10:00:04')), now)
      expect(await service.attempt(id, now)).toMatchObject({ answeredAt: { 0: third.getTime() }, answers: { 0: 'a', 1: null, 2: 'b' }, kind: 'finished' })
    })

    test('an error of the database names no answer: such errors are logged whole', async () => {
      const { PayloadItemAttempts } = await import('./repository')
      const attempts = new PayloadItemAttempts({ id: learner.id }, async () => payload)
      const id = await begin(learner, 'beispiel-lesen-3')
      // Postgres takes no such character.
      const answers = given({ 0: 'what I chose\u0000' }, morning)
      for (const write of [() => attempts.save(id, answers, morning), () => attempts.finish(id, answers, () => ({}), morning)]) {
        const error: Error = await write().then(() => expect.fail('it was written'), (reason) => reason)
        expect(inspect(error, { depth: 10, showHidden: true })).not.toContain('what I chose')
        // What the log names.
        expect(kindOf(error)).toBe('22P05')
        expect(error.message).toBe('An attempt at an exam task could not be read or written (22P05).')
      }
      expect((await serviceOf(learner).attempt(id, morning))).toMatchObject({ answers: {}, kind: 'open' })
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
        // A number is how many were right at first try.
        expect(given).not.toMatch(/"(answer|right|results|explanation|checked|isRight)":(?!null|\d)/)
      }
    }, 30_000)

    test('once checked, no answer is taken any more', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'beispiel-lesen-3')
      await service.finish(id, given({ 0: 'richtig' }, morning), morning)
      expect(await service.save(id, given({ 0: 'falsch' }, morning), morning)).toEqual({ kind: 'finished' })
      expect(await service.finish(id, given({ 0: 'falsch' }, morning), morning)).toBe(true)
      expect(await service.attempt(id, morning)).toMatchObject({ checked: { 0: { given: 'richtig', isRight: false } } })
    })

    test('of two clicks at once one attempt begins, and one that is open goes on', async () => {
      const service = serviceOf(learner)
      const [one, two] = await Promise.all([begin(learner, 'frei-4'), begin(learner, 'frei-4')])
      expect(one).toBe(two)
      expect(await begin(learner, 'frei-4', 'exam')).toBe(one)
      expect(await service.task(ids['frei-4'], morning)).toMatchObject({ open: one })
      expect((await service.overview(morning)).open).toEqual([{ answered: expect.any(Number), attempt: one, part: 'lesen-4', total: expect.any(Number) }])
      await service.finish(one, {}, morning)
      expect((await service.overview(morning)).open).toEqual([])
    })

    test('a practice attempt without an answer can be begun anew in another way, and any other goes on', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'frei-4')
      expect(await service.task(ids['frei-4'], morning)).toMatchObject({ open: null })
      expect(await begin(learner, 'frei-4', 'exam', at('01T10:05:00'))).toBe(id)
      expect(await service.attempt(id, at('01T10:05:00'))).toMatchObject({ mode: 'exam', msLeft: 420_000, repetition: false })
      // The clock does not begin again, and there is no way back to practice.
      expect(await begin(learner, 'frei-4', 'exam', at('01T10:06:00'))).toBe(id)
      expect(await begin(learner, 'frei-4', 'practice', at('01T10:06:00'))).toBe(id)
      expect(await service.attempt(id, at('01T10:06:00'))).toMatchObject({ mode: 'exam', msLeft: 360_000 })
      expect(await service.task(ids['frei-4'], at('01T10:06:00'))).toMatchObject({ open: id })

      const answered = await begin(learner, 'frei-5')
      await service.save(answered, given({ 0: 'a' }, morning), morning)
      expect(await service.task(ids['frei-5'], morning)).toMatchObject({ open: answered })
      expect(await begin(learner, 'frei-5', 'exam')).toBe(answered)
      expect(await service.attempt(answered, morning)).toMatchObject({ answers: { 0: 'a' }, mode: 'practice', msLeft: null })
      // An answer that was emptied again is none (#174: what Continue counts).
      const howFar = async () => (await service.overview(morning)).open.find((each) => each.attempt === answered)?.answered
      expect(await howFar()).toBe(1)
      await service.save(answered, given({ 0: null }, at('01T10:30:00')), at('01T10:30:00'))
      expect(await howFar()).toBe(0)
    })

    test('what is begun comes before anything new, in the list and for today', async () => {
      const service = serviceOf(learner)
      await service.finish(await begin(learner, 'frei-5'), {}, morning)
      const again = await begin(learner, 'frei-5')
      await service.save(again, given({ 0: 'a' }, morning), morning)
      expect((await service.overview(morning)).tasks[0]).toMatchObject({ id: ids['frei-5'], timesDone: 1 })
      expect(await service.suggestion(morning)).toEqual({ id: ids['frei-5'], part: 'lesen-5' })
      expect(await service.suggestion(morning, { id: ids['frei-1'], part: 'lesen-1' })).toEqual({ id: ids['frei-5'], part: 'lesen-5' })
      // Of two that are begun, the one of the plan stays.
      await begin(learner, 'frei-1')
      expect(await service.suggestion(morning, { id: ids['frei-5'], part: 'lesen-5' })).toEqual({ id: ids['frei-5'], part: 'lesen-5' })
      expect(await service.suggestion(morning, { id: ids['frei-1'], part: 'lesen-1' })).toEqual({ id: ids['frei-1'], part: 'lesen-1' })
    })

    test('two windows answering different items at once lose nothing', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, 'frei-1')
      await Promise.all([service.save(id, given({ 0: 'a' }, morning), morning), service.save(id, given({ 1: 'b' }, morning), morning), service.save(id, given({ 2: 'c' }, morning), morning)])
      expect((await service.attempt(id, morning))?.answers).toEqual({ 0: 'a', 1: 'b', 2: 'c' })
    })

    test('nobody sees or changes the attempt of another', async () => {
      const id = await begin(learner, 'beispiel-lesen-3')
      const stranger = serviceOf(other)
      expect(await stranger.attempt(id, morning)).toBeNull()
      expect(await stranger.save(id, given({ 0: 'richtig' }, morning), morning)).toEqual({ kind: 'gone' })
      expect(await stranger.finish(id, {}, morning)).toBe(false)
      expect((await api.call('GET', 'exam-attempts', other)).body.docs).toEqual([])
      expect((await api.call('PATCH', `exam-attempts/${id}`, learner, { deadline: null })).status).toBe(403)
      expect(await serviceOf(learner).attempt(id, morning)).toMatchObject({ answers: {}, kind: 'open' })
    })

    describe('what was wrong', () => {
      const day = (date: number) => at(`${String(date).padStart(2, '0')}T10:00:00`)
      const doAgain = async (account: ApiAccount, key: string, answers: GivenAnswers, now: Date) => {
        const id = await serviceOf(account).begin(ids[key], 'again', now)
        if (id === null) return null
        const open = await serviceOf(account).attempt(id, now)
        await serviceOf(account).finish(id, given(answers, now), now)
        return open?.items.map(({ number }) => number)
      }

      test('comes back three days later, only that, and after it was right once more after ten', async () => {
        const service = serviceOf(learner)
        const first = await begin(learner, 'frei-4', 'practice', day(1))
        await service.finish(first, given({ 0: 'richtig', 1: 'richtig', 2: 'falsch' }, day(1)), day(1))

        expect((await service.overview(day(3))).again).toEqual([])
        expect(await service.begin(ids['frei-4'], 'again', day(3))).toBeNull()
        expect((await service.overview(day(4))).again).toEqual([{ id: ids['frei-4'], items: 1, part: 'lesen-4', topic: 'medien' }])
        expect(await service.task(ids['frei-4'], day(4))).toMatchObject({ again: 1 })

        expect(await doAgain(learner, 'frei-4', { 1: 'falsch' }, day(4))).toEqual([2])
        expect((await service.overview(day(13))).again).toEqual([])
        expect(await doAgain(learner, 'frei-4', { 1: 'falsch' }, day(14))).toEqual([2])
        expect((await service.overview(day(30))).again).toEqual([])
        expect((await serviceOf(other).overview(day(4))).again).toEqual([])
      })

      test('an item that is gone from the task is not due, and not in the result', async () => {
        const service = serviceOf(learner)
        const { id: task, items } = await payload.findByID({ collection: 'exam-tasks', id: ids['frei-4'] })
        const open = await begin(learner, 'frei-4', 'practice', day(1))
        await service.finish(await begin(other, 'frei-4', 'practice', day(1)), given({ 0: 'richtig', 1: 'falsch' }, day(1)), day(1))
        // The admin refuses a published task with too few items, so it is done underneath.
        const { drizzle } = payload.db as unknown as { drizzle: { execute(query: unknown): Promise<unknown> } }
        await drizzle.execute(sql`DELETE FROM "exam_tasks_items" WHERE "_parent_id" = ${task} AND "_order" = 3`)
        try {
          await service.finish(open, given({ 0: 'richtig', 1: 'falsch', 2: 'falsch' }, day(1)), day(1))
          expect((await service.overview(day(1))).firstTry['lesen-4']).toMatchObject({ right: 2, total: 2 })
          expect((await serviceOf(other).overview(day(5))).again).toEqual([])
          expect(await serviceOf(other).task(task, day(5))).toMatchObject({ again: 0 })
        } finally {
          await payload.update({ collection: 'exam-tasks', data: { items }, id: task })
        }
      })

      test('only the items asked again take answers and are checked', async () => {
        const service = serviceOf(learner)
        await service.finish(await begin(learner, 'frei-4', 'practice', day(1)), given({ 0: 'richtig' }, day(1)), day(1))
        const id = await service.begin(ids['frei-4'], 'again', day(4))
        await service.save(id, given({ 0: 'falsch', 1: 'falsch' }, day(4)), day(4))
        await service.finish(id, {}, day(4))
        const finished = await service.attempt(id, day(4))
        expect(finished).toMatchObject({ answers: { 1: 'falsch' }, isWhole: false, mode: 'practice', repetition: true })
        expect(finished?.kind === 'finished' && Object.keys(finished.checked)).toEqual(['1', '2'])
      })
    })

    test('right at first try counts each task once: not a repetition, and not one that is only begun', async () => {
      const service = serviceOf(learner)
      const none = { isEnough: false, right: 0, total: 0 }
      expect((await service.overview(morning)).firstTry).toEqual({ 'lesen-1': none, 'lesen-2': none, 'lesen-3': none, 'lesen-4': none, 'lesen-5': none })
      await service.finish(await begin(learner, 'frei-4'), given({ 0: 'richtig', 1: 'richtig' }, morning), morning)
      await service.finish(await begin(learner, 'frei-4'), given({ 0: 'richtig', 1: 'falsch', 2: 'falsch' }, morning), morning)
      await begin(learner, 'frei-1')
      expect((await service.overview(morning)).firstTry).toMatchObject({ 'lesen-1': none, 'lesen-4': { isEnough: false, right: 1, total: 3 } })
      expect((await service.overview(morning)).tasks.find(({ id }) => id === ids['frei-4'])).toMatchObject({ timesDone: 1 })
      // The list says on how many days, the page of the task how many times.
      expect(await service.task(ids['frei-4'], morning)).toMatchObject({ timesDone: 2 })
    })

    test('for today there is a task of the part that needs it most, what is due first', async () => {
      const service = serviceOf(learner)
      const done = async (key: string, answers: GivenAnswers, now: Date) => service.finish(await begin(learner, key, 'practice', now), given(answers, now), now)
      // Nothing is known yet: the first part. Then the parts that are known least.
      expect(await service.suggestion(morning)).toEqual({ id: ids['frei-1'], part: 'lesen-1' })
      await done('frei-1', { 0: 'a', 1: 'c', 2: 'b', 3: 'b', 4: 'a' }, morning)
      expect(await service.suggestion(morning)).toEqual({ id: ids['frei-2'], part: 'lesen-2' })
      for (const key of ['frei-2', 'beispiel-lesen-3', 'frei-5']) await done(key, {}, morning)
      expect(await service.suggestion(morning)).toEqual({ id: ids['frei-4'], part: 'lesen-4' })
      await done('frei-4', { 0: 'richtig', 1: 'falsch', 2: 'falsch' }, morning)
      // The one of the day's plan stays, also when it is done, unless another is begun or it is gone.
      const ofThePlan = { id: ids['frei-1'], part: 'lesen-1' as const }
      expect(await service.suggestion(morning, ofThePlan)).toEqual(ofThePlan)
      expect(await service.suggestion(morning, { id: 999_999, part: 'lesen-1' })).not.toMatchObject({ id: 999_999 })
      // Done today it stays as well, also when another one is begun. From another day it does not.
      await begin(learner, 'frei-2')
      expect(await service.suggestion(morning, ofThePlan)).toEqual(ofThePlan)
      expect(await service.suggestion(at('02T10:00:00'), ofThePlan)).toEqual({ id: ids['frei-2'], part: 'lesen-2' })
      await service.finish(await begin(learner, 'frei-2'), {}, morning)
      // Every task is done; three days later the wrong ones are due, and Teil 3 is known least of those.
      expect(await service.suggestion(at('04T10:00:00'))).toEqual({ id: ids['beispiel-lesen-3'], part: 'lesen-3' })
    })

    describe('under exam conditions', () => {
      test('the server holds the time: answers count until it is over, and a few seconds longer', async () => {
        const service = serviceOf(learner)
        const id = await begin(learner, 'frei-4', 'exam')
        expect(await service.attempt(id, at('01T10:02:00'))).toMatchObject({ kind: 'open', mode: 'exam', msLeft: 300_000 })
        expect(await service.save(id, given({ 0: 'richtig' }, at('01T10:06:59')), at('01T10:06:59'))).toMatchObject({ kind: 'open', msLeft: 1000 })
        expect(await service.save(id, given({ 1: 'falsch' }, at('01T10:07:04')), at('01T10:07:04'))).toMatchObject({ kind: 'open', msLeft: 0 })
        expect(await service.save(id, given({ 2: 'falsch' }, at('01T10:07:06')), at('01T10:07:06'))).toEqual({ kind: 'finished' })
        expect(await service.attempt(id, at('01T11:00:00'))).toMatchObject({
          checked: { 0: { isRight: true }, 1: { isRight: true }, 2: { given: null, isRight: false } },
          kind: 'finished',
          timeUp: true,
        })
      })

      test('handing in too late keeps what was saved, and nothing that comes with it', async () => {
        const service = serviceOf(learner)
        const id = await begin(learner, 'frei-4', 'exam')
        await service.save(id, given({ 0: 'richtig' }, morning), morning)
        expect(await service.finish(id, given({ 1: 'falsch' }, at('01T10:07:10')), at('01T10:07:10'))).toBe(true)
        expect(await service.attempt(id, at('01T10:07:10'))).toMatchObject({ answers: { 0: 'richtig' }, checked: { 1: { given: null } } })
      })

      test.each([
        ['01T10:05:00', false],
        // The clock on the page runs a little ahead of the server's, by the time a request takes.
        ['01T10:06:59', true],
      ])('handed in at %s, the result says that the time was up: %s', async (end, timeUp) => {
        const service = serviceOf(learner)
        const id = await begin(learner, 'frei-4', 'exam')
        await service.finish(id, {}, at(end))
        expect(await service.attempt(id, at(end))).toMatchObject({ kind: 'finished', timeUp })
      })

      test('an attempt nobody came back to is handed in by itself, as of its end', async () => {
        const service = serviceOf(learner)
        const id = await begin(learner, 'frei-4', 'exam')
        await service.save(id, given({ 0: 'richtig' }, morning), morning)
        const later = at('09T10:00:00')
        const overview = await service.overview(later)
        expect(overview.open).toEqual([])
        expect(overview.firstTry['lesen-4']).toMatchObject({ right: 1, total: 3 })
        expect((await api.call('GET', `exam-attempts/${id}`, learner)).body).toMatchObject({ finishedAt: '2026-06-01T10:07:00.000Z' })
        expect(await service.task(ids['frei-4'], later)).toMatchObject({ again: 2, open: null })
      })
    })
  })
})
