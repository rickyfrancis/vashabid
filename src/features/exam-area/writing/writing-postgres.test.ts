// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import type { AiService } from '@/lib/ai/service'
import { Spending } from '@/lib/ai/spending'
import { oncePerProcess } from '@/lib/rate-limit/once-per-process'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { GradingRunner } from './runner'
import type { WritingService } from './service'

/** Writing practice (#140) on a real Postgres, with the example's letter task and the fake provider of AI. */
describe.skipIf(!process.env.DATABASE_URL)('writing practice (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let task: number
  let provider: FakeProvider
  let ai: AiService
  let makeAi: () => AiService
  let serviceOf: (account: TestAccount, features?: 'ai'[]) => WritingService
  let runner: (options?: { leaseMs?: number }) => GradingRunner
  let learner: TestAccount
  let number = 0
  const gradeSoon = vi.fn()
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-writing-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('writing140'))
    const [{ writingServiceFor }, { GradingRunner: Runner }, { AiService: Service }] = await Promise.all([
      import('./service'),
      import('./runner'),
      import('@/lib/ai/service'),
    ])
    const getPayload = async () => payload
    makeAi = () => new Service({ getPayload, limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 1_000 }, provider })
    serviceOf = (account, features = ['ai']) =>
      writingServiceFor({ accountStatus: 'active', features, id: account.id }, { ai, gradeSoon, payload: getPayload })
    runner = (options) => new Runner({ ai, payload: getPayload, ...options })

    const copy = bundleCopy()
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', where: { importKey: { equals: 'beispiel-schreiben' } } })
    task = docs[0].id
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    number += 1
    gradeSoon.mockReset()
    provider = new FakeProvider()
    ai = makeAi()
    learner = await createAccount(payload, `Writer ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
    await ai.giveConsent(learner, 'fake')
  })

  const plan = { closing: 'Mit freundlichen Grüßen', greeting: 'Sehr geehrte Frau Lorenz', points: ['krank', 'eine Woche', '', ''] }
  const text = `Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin krank. Ich fehle eine Woche. Was kann ich zu Hause üben?\n\nMit freundlichen Grüßen\nAda`
  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)
  const usage = async () => (await payload.find({ collection: 'ai-usage', pagination: false, where: { learner: { equals: learner.id } } })).docs

  /** A stored document as one can be made from: without the ids of its own and of its rows. */
  const withoutIds = <T,>(document: T): T => JSON.parse(JSON.stringify(document, (key, value) => (key === 'id' ? undefined : value)))

  const judged = (level: string, quote = 'weil ich bin krank') => ({ level, quotes: [quote], reason: { english: 'Why.', german: 'Warum.' } })
  const verdict = (level: string, quote?: string) =>
    JSON.stringify({ aboutTask: true, communication: judged(level), correctness: judged(level), corrections: [], task: judged(level, quote), vocabulary: judged(level) })

  /** Begins the letter and gives what its page needs to save it. */
  async function begun(service = serviceOf(learner), mode: 'exam' | 'practice' = 'practice') {
    await service.begin(task, mode)
    const { first } = (await service.open(task))!
    return first!
  }
  async function handedIn(service = serviceOf(learner), written = text) {
    const { id, revision } = await begun(service)
    expect(await service.handIn({ id, base: revision, letter: { plan, text: written }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
    return id
  }
  const opened = async (service = serviceOf(learner)) => (await service.open(task))!

  describe('a letter', () => {
    test('can be picked and read, without the model letter', async () => {
      const service = serviceOf(learner)
      expect(await service.tasks()).toEqual([{ id: task, isRetired: false, points: null, pointsBy: null, status: 'new', topic: 'unterricht', topicIdea: 'Beispiel-Verlag' }])
      const view = await opened(service)
      expect(view).toMatchObject({ first: null, mode: null, model: null, second: null })
      expect(view.task.points).toHaveLength(4)
      expect(JSON.stringify(view)).not.toContain('Nähkurs kommen, weil meine Mutter')
      for (const id of [0, -1, 1.5, 999_999, 2 ** 40, 'x', null]) expect(await service.open(id)).toBeNull()
    })

    test('is begun once, however often somebody taps', async () => {
      const service = serviceOf(learner)
      await Promise.all([service.begin(task, 'practice'), service.begin(task, 'practice'), service.begin(task, 'exam')])
      await service.begin(task, 'exam')
      const { totalDocs } = await payload.count({ collection: 'exam-submissions', where: { learner: { equals: learner.id } } })
      expect(totalDocs).toBe(1)
      expect((await service.tasks())[0].status).toBe('open')
    })

    test('is saved with its plan while one writes, and is there again later', async () => {
      const service = serviceOf(learner)
      const { id, revision } = await begun(service)
      expect(await service.save({ id, base: revision, letter: { plan, text: 'Sehr' }, revision: 'r1' })).toEqual({ kind: 'saved' })
      expect((await opened(service)).first).toMatchObject({ plan, revision: 'r1', state: 'draft', text: 'Sehr' })
    })

    test('is saved again when the answer got lost on the way, and never over a text that the window does not know', async () => {
      const service = serviceOf(learner)
      const { id, revision } = await begun(service)
      const one = { base: revision, id, letter: { plan, text: 'eins' }, revision: 'r1' }
      expect([await service.save(one), await service.save(one)]).toEqual([{ kind: 'saved' }, { kind: 'saved' }])
      expect(await service.save({ base: 'r1', id, letter: { plan, text: 'eins zwei' }, revision: 'r2' })).toEqual({ kind: 'saved' })
      // A save that arrives late, or from another window that still knows the beginning only.
      for (const late of [one, { ...one, letter: { plan, text: 'anders' }, revision: 'x1' }]) expect(await service.save(late)).toEqual({ kind: 'other-copy' })
      const { first } = await opened(service)
      expect(first).toMatchObject({ revision: 'r2', text: 'eins zwei' })
      expect(Math.abs(first!.savedAt - Date.now())).toBeLessThan(60_000)
    })

    test('that is longer than any letter is not taken, and the page is told so', async () => {
      const service = serviceOf(learner, [])
      const { id, revision } = await begun(service)
      const long = { base: revision, id, letter: { plan, text: 'x'.repeat(4_001) }, revision: 'r1' }
      expect(await service.save(long)).toEqual({ kind: 'not-taken' })
      expect(await service.handIn(long)).toEqual({ kind: 'not-taken' })
      expect((await opened(service)).first).toMatchObject({ revision, state: 'draft' })
    })

    test('with half an emoji is saved and handed in all the same', async () => {
      const service = serviceOf(learner, [])
      const { id, revision } = await begun(service)
      const half = { plan: { ...plan, points: ['\uD83D', '', '', ''] }, text: `${text} \uD83D` }
      expect(await service.save({ base: revision, id, letter: half, revision: 'r1' })).toEqual({ kind: 'saved' })
      expect(await service.handIn({ base: 'r1', id, letter: half, revision: 'r2' })).toEqual({ kind: 'handed-in' })
      expect((await opened(service)).first!.text).toBe(`${text} \uFFFD`)
    })

    test('of somebody else can be neither read, nor saved, nor handed in', async () => {
      const { id, revision } = await begun()
      const other = serviceOf(await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] }))
      expect((await other.open(task))!.first).toBeNull()
      expect(await other.save({ id, base: revision, letter: { plan, text: 'x' }, revision: 'x' })).toEqual({ kind: 'closed' })
      expect(await other.handIn({ id, base: revision, letter: { plan, text }, revision: 'x' })).toEqual({ kind: 'closed' })
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handIn(id, revision)
      await runner().work()
      await other.gradeAgain(id)
      await other.beginSecond(task)
      expect((await opened()).first).toMatchObject({ state: 'done' })
      expect((await other.open(task))!.second).toBeNull()
    })
    const handIn = (id: number, revision: string) => serviceOf(learner).handIn({ id, base: revision, letter: { plan, text }, revision: 'h' })

    test('is in the API for its learner only, without what the server keeps for itself, and nobody can write it there', async () => {
      const { id } = await begun()
      const other = await createAccount(payload, `Reader ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
      const as = async (account: TestAccount) => ({
        overrideAccess: false as const,
        user: { ...(await payload.findByID({ collection: 'users', id: account.id })), collection: 'users' as const },
      })
      const own = await payload.find({ collection: 'exam-submissions', ...(await as(learner)) })
      expect(own.docs.map((doc) => doc.id)).toEqual([id])
      for (const field of ['revision', 'lease', 'claimedAt', 'leaseUntil']) expect(own.docs[0]).not.toHaveProperty(field)
      expect((await payload.find({ collection: 'exam-submissions', ...(await as(other)) })).docs).toEqual([])
      await expect(payload.update({ collection: 'exam-submissions', data: { state: 'done' }, id, ...(await as(learner)) })).rejects.toThrow()
      await expect(payload.delete({ collection: 'exam-submissions', id, ...(await as(learner)) })).rejects.toThrow()
    })

    test('under exam conditions has 30 minutes from its beginning, also after a reload', async () => {
      const service = serviceOf(learner)
      const { id } = await begun(service, 'exam')
      const view = await opened(service)
      expect(view.mode).toBe('exam')
      expect(view.secondsLeft).toBeGreaterThan(29 * 60)
      expect(view.secondsLeft).toBeLessThanOrEqual(30 * 60)
      await run(sql`UPDATE "exam_submissions" SET "created_at" = now() - interval '31 minutes' WHERE "id" = ${id}`)
      expect((await opened(service)).secondsLeft).toBe(0)
    })

    test('of a task that was retired meanwhile can be finished, graded and read, and the task is given to nobody else', async () => {
      const retire = (lifecycleStatus: 'active' | 'archived') => payload.update({ collection: 'exam-tasks', data: { lifecycleStatus }, id: task, overrideAccess: true })
      const { id, revision } = await begun()
      await retire('archived')
      try {
        const other = serviceOf(await createAccount(payload, `Late ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] }))
        expect(await other.open(task)).toBeNull()
        expect(await other.tasks()).toEqual([])

        expect(await opened()).toMatchObject({ first: { state: 'draft' }, isRetired: true })
        expect((await serviceOf(learner).tasks())[0]).toMatchObject({ id: task, isRetired: true, status: 'open' })
        provider.next = { outcome: 'answered', text: verdict('B1') }
        expect(await handIn(id, revision)).toEqual({ kind: 'handed-in' })
        await runner().work()
        expect((await opened()).first).toMatchObject({ grade: { points: 16 }, state: 'done' })
        await serviceOf(learner).beginSecond(task)
        const { second } = await opened()
        expect(await serviceOf(learner).handIn({ base: second!.revision, id: second!.id, letter: { plan, text: 'kurz' }, revision: 's' })).toEqual({ kind: 'handed-in' })
        expect((await serviceOf(learner).tasks())[0]).toMatchObject({ isRetired: true, status: 'done' })
        await serviceOf(learner).begin(task, 'practice')
        expect((await opened()).second).toMatchObject({ state: 'done' })
      } finally {
        await retire('active')
      }
    })

    test('once handed in can be changed no more', async () => {
      const id = await handedIn()
      expect(await serviceOf(learner).save({ id, base: 'r-end', letter: { plan, text: 'late' }, revision: 'r9' })).toEqual({ kind: 'closed' })
      expect((await opened()).first).toMatchObject({ state: 'waiting', text })
    })
  })

  describe('without AI', () => {
    const ungraded = async (service = serviceOf(learner)) => {
      await handedIn(service)
      const view = await opened(service)
      expect(gradeSoon).not.toHaveBeenCalled()
      expect(provider.last).toBeUndefined()
      return view
    }

    test('the text is kept and the model letter is there: AI is not switched on for the account', async () => {
      const view = await ungraded(serviceOf(learner, []))
      expect(view.first).toMatchObject({ failure: 'not-allowed', grade: null, state: 'failed', text })
      expect(view.model?.text).toContain('Nähkurs')
    })

    test('the same when the learner has not agreed', async () => {
      await ai.withdrawConsent(learner)
      expect((await ungraded()).first).toMatchObject({ failure: 'no-consent', state: 'failed', text })
    })

    test('the same when there is no AI here', async () => {
      ai = new (await import('@/lib/ai/service')).AiService({ getPayload: async () => payload, limits: { dailyRequests: 1, dailyUsd: 1, monthlyUsd: 1 }, provider: null })
      expect((await ungraded()).first).toMatchObject({ failure: 'not-available', state: 'failed', text })
    })

    test('a second version can be written all the same', async () => {
      const service = serviceOf(learner, [])
      await handedIn(service)
      await service.beginSecond(task)
      const { second } = await opened(service)
      expect(second).toMatchObject({ state: 'draft', text })
    })

    test('too few words are not graded, by our own rule, and the model letter is there', async () => {
      await handedIn(serviceOf(learner), 'Hallo Frau Lorenz, ich bin krank.')
      const { first, model } = await opened()
      expect(first).toMatchObject({ grade: { points: 0, zero: 'too-short' }, state: 'done' })
      expect(model?.text).toContain('Nähkurs')
      expect(gradeSoon).not.toHaveBeenCalled()
      expect((await serviceOf(learner).tasks())[0]).toMatchObject({ points: null, status: 'done' })

      // There is nothing to compare the second version with.
      await serviceOf(learner).beginSecond(task)
      const { second } = await opened()
      await serviceOf(learner).handIn({ base: second!.revision, id: second!.id, letter: { plan, text }, revision: 's' })
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await runner().work()
      expect(await opened()).toMatchObject({ comparison: null, second: { grade: { points: 16 } } })
    })

    test('a letter that is finished without a grade is finished, until somebody writes it anew', async () => {
      const service = serviceOf(learner, [])
      await handedIn(service)
      expect((await service.tasks())[0].status).toBe('done')
      await service.beginSecond(task)
      expect((await service.tasks())[0].status).toBe('open')
    })

    test('the letters that are done take turns: the one that was done longest ago comes first', async () => {
      const service = serviceOf(learner, [])
      const { createdAt: _, updatedAt: __, ...copied } = withoutIds(await payload.findByID({ collection: 'exam-tasks', depth: 0, id: task }))
      const ids = [task]
      for (const key of ['copy-a', 'copy-b']) {
        const items = { ...copied, _status: 'published' as const, importKey: key, title: key }
        ids.push((await payload.create({ collection: 'exam-tasks', data: items as never, overrideAccess: true })).id)
      }
      try {
        const order = async () => (await service.tasks()).map(({ id }) => id)
        const done = async (id: number) => {
          await service.begin(id, 'practice')
          const { first } = (await service.open(id))!
          await service.handIn({ base: first!.revision, id: first!.id, letter: { plan, text }, revision: 'x' })
        }
        for (const id of [ids[1], ids[0], ids[2]]) await done(id)
        expect(await order()).toEqual([ids[1], ids[0], ids[2]])
        await done(ids[1])
        expect(await order()).toEqual([ids[0], ids[2], ids[1]])
      } finally {
        // A task with a letter stays (#185): the letters written here go first.
        await payload.delete({ collection: 'exam-submissions', overrideAccess: true, where: { task: { in: ids.slice(1) } } })
        for (const id of ids.slice(1)) await payload.delete({ collection: 'exam-tasks', id, overrideAccess: true })
      }
    })
  })

  describe('grading', () => {
    test('happens in the background and is there when the learner comes back, with who graded', async () => {
      provider.next = { outcome: 'answered', text: verdict('B1') }
      const id = await handedIn()
      expect(gradeSoon).toHaveBeenCalledOnce()
      expect((await opened()).first).toMatchObject({ grade: null, state: 'waiting' })

      await runner().work()

      const view = await opened()
      expect(view.first).toMatchObject({ failure: null, grade: { level: 'B1', points: 16 }, state: 'done' })
      expect(view.model).toBeNull()
      expect(await payload.findByID({ collection: 'exam-submissions', id })).toMatchObject({ gradingVersion: '2', model: 'fake', provider: 'fake' })
      expect((await serviceOf(learner).tasks())[0]).toMatchObject({ points: 16, status: 'open' })
    })

    test('asks once more for an answer whose quote is not in the letter, and then gives up', async () => {
      const answers = [verdict('B1', 'Das steht nicht im Brief.'), verdict('A2')]
      vi.spyOn(provider, 'next', 'get').mockImplementation(() => ({ outcome: 'answered', text: answers.shift() ?? verdict('B1', 'nirgends') }))
      await handedIn()
      await runner().work()
      expect((await opened()).first).toMatchObject({ grade: { points: 8 }, state: 'done' })
      expect(await usage()).toHaveLength(2)

      const other = await createAccount(payload, `Unlucky ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
      await ai.giveConsent(other, 'fake')
      await handedIn(serviceOf(other))
      await runner().work()
      expect((await serviceOf(other).open(task))!.first).toMatchObject({ failure: 'invalid-answer', grade: null, state: 'failed' })
    })

    test('is done once when two servers look for work at the same time', async () => {
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handedIn()
      await Promise.all([runner().work(), runner().work(), runner().work()])
      expect(await usage()).toHaveLength(1)
      expect((await opened()).first!.state).toBe('done')
    })

    test('is done once, with one reservation each, by two copies of the program: instrumentation has its own of every module', async () => {
      vi.resetModules()
      const [copy, { AiService: CopyOfAi }] = await Promise.all([import('./runner'), import('@/lib/ai/service')])
      const getPayload = async () => payload
      const second = new copy.GradingRunner({ ai: new CopyOfAi({ getPayload, limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 1_000 }, provider }), payload: getPayload })
      const original = runner()
      expect(second.constructor).not.toBe(original.constructor)

      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handedIn()
      await Promise.all([original.work(), second.work(), original.work(), second.work()])
      expect(await usage()).toHaveLength(1)
      expect((await opened()).first!.state).toBe('done')
    })

    test('that failed keeps its reason, and is only tried again when the learner asks', async () => {
      provider.next = { outcome: 'refused' }
      const id = await handedIn()
      await runner().work()
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: 'refused', state: 'failed' })
      expect(await usage()).toHaveLength(1)

      provider.next = { outcome: 'answered', text: verdict('B1') }
      await Promise.all([serviceOf(learner).gradeAgain(id), serviceOf(learner).gradeAgain(id)])
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: null, state: 'done' })
      expect(await usage()).toHaveLength(2)
    })

    test('whose server stopped before anything was sent goes on by itself', async () => {
      provider.next = { outcome: 'answered', text: verdict('B1') }
      const id = await handedIn()
      await run(sql`UPDATE "exam_submissions" SET "state" = 'running', "lease" = 'gone', "claimed_at" = now() - interval '9 minutes', "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
      await runner().work()
      expect((await opened()).first!.state).toBe('done')
    })

    test('whose server stopped after it may have been paid for waits for the learner', async () => {
      const id = await handedIn()
      await run(sql`UPDATE "exam_submissions" SET "state" = 'running', "lease" = 'gone', "claimed_at" = now() - interval '9 minutes', "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
      await payload.create({
        collection: 'ai-usage',
        data: { cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.2, day: '2026-12-17', inputTokens: 0, learner: learner.id, model: 'fake', outcome: 'started', outputTokens: 0, provider: 'fake', purpose: 'grading' },
        overrideAccess: true,
      })
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: 'interrupted', state: 'failed' })
      expect(provider.last).toBeUndefined()
    })

    test.each([-60, 60])('the same when the clock of the server is %i minutes off that of the database', async (minutes) => {
      vi.useFakeTimers({ now: Date.now() + minutes * 60_000, toFake: ['Date'] })
      // Its books take the same clock.
      ai = makeAi()
      try {
        const id = await handedIn()
        vi.spyOn(provider, 'prepare').mockImplementation(() => {
          throw new Error('The server stops here')
        })
        const reserving = vi.spyOn(Spending.prototype, 'reserve')
        await runner().work()
        expect(reserving).not.toHaveBeenCalled()
        // As if it had stopped before it asked for anything, and then after.
        const stopped = sql`UPDATE "exam_submissions" SET "state" = 'running', "lease" = 'gone', "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`
        vi.mocked(provider.prepare).mockRestore()
        await run(stopped)
        provider.next = { outcome: 'answered', text: verdict('B1') }
        await runner().work()
        expect((await opened()).first!.state).toBe('done')
        await run(stopped)
        await runner().work()
        expect((await opened()).first).toMatchObject({ failure: 'interrupted', state: 'failed' })
        expect(await usage()).toHaveLength(1)
      } finally {
        vi.useRealTimers()
      }
    })

    /** Lets something happen after the runner has taken the letter and before anything is sent. */
    const whileReserving = (happens: () => Promise<unknown>) => {
      const reserve = Spending.prototype.reserve
      vi.spyOn(Spending.prototype, 'reserve').mockImplementation(async function (this: Spending, ...planned) {
        await happens()
        return reserve.apply(this, planned)
      })
    }

    test('is not asked for when another server has taken the letter since', async () => {
      const id = await handedIn()
      whileReserving(() => run(sql`UPDATE "exam_submissions" SET "lease" = 'of another server' WHERE "id" = ${id}`))
      await runner().work()
      expect(provider.last).toBeUndefined()
      expect(await usage()).toHaveLength(0)
      expect((await opened()).first!.state).toBe('running')
    })

    test('is not asked for when AI was switched off meanwhile', async () => {
      await handedIn()
      whileReserving(() => payload.update({ collection: 'users', data: { exams: ['dtz-b1', 'lid'], features: [] }, id: learner.id, overrideAccess: true }))
      await runner().work()
      expect(provider.last).toBeUndefined()
      expect((await opened()).first).toMatchObject({ failure: 'not-allowed', state: 'failed' })
    })

    /** A request of the AI layer that may have been paid for, by the clock of this server. */
    const paidFor = () =>
      payload.create({
        collection: 'ai-usage',
        data: { cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.2, day: '2026-12-17', inputTokens: 0, learner: learner.id, model: 'fake', outcome: 'started', outputTokens: 0, provider: 'fake', purpose: 'grading' },
        overrideAccess: true,
      })
    const leaseOf = async (id: number) => (await run(sql`SELECT "lease" FROM "exam_submissions" WHERE "id" = ${id}`)).rows[0].lease

    test('taken back after it may have been paid for still takes the grade of the server that had it, until the learner asks again', async () => {
      const id = await handedIn()
      await run(sql`UPDATE "exam_submissions" SET "state" = 'running', "lease" = 'gone', "claimed_at" = now() - interval '9 minutes', "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
      await paidFor()
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: 'interrupted', state: 'failed' })
      expect(await leaseOf(id)).toBe('gone')
      // Then the letter is nobody's: a late answer would come after the learner's new request.
      await serviceOf(learner).gradeAgain(id)
      expect(await leaseOf(id)).toBeNull()
    })

    test('paid for, that arrives after another server has taken the letter back, is kept: it belongs to that letter', async () => {
      const id = await handedIn()
      provider.next = { outcome: 'answered', text: verdict('B1') }
      const prepare = provider.prepare.bind(provider)
      vi.spyOn(provider, 'prepare').mockImplementationOnce((request) => {
        const prepared = prepare(request)
        return {
          ...prepared,
          send: async (signal) => {
            const answer = await prepared.send(signal)
            // As if this server had stopped answering for a while: another one finds the letter late.
            const atWork = oncePerProcess('letters-being-graded', () => new Set<string>())
            const ours = [...atWork]
            atWork.clear()
            await run(sql`UPDATE "exam_submissions" SET "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
            await runner().work()
            ours.forEach((lease) => atWork.add(lease))
            expect((await opened()).first).toMatchObject({ failure: 'interrupted', state: 'failed' })
            return answer
          },
        }
      })
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: null, grade: { points: expect.any(Number) }, state: 'done' })
      expect(await usage()).toHaveLength(1)
    })

    test('counts as maybe paid for also when the clock of the server went back a little meanwhile', async () => {
      const id = await handedIn()
      await paidFor()
      await run(sql`
        UPDATE "exam_submissions" SET "state" = 'running', "lease" = 'gone', "lease_until" = now() - interval '1 minute',
          "claimed_at" = (SELECT "created_at" FROM "ai_usage" ORDER BY "id" DESC LIMIT 1) + interval '2 seconds'
        WHERE "id" = ${id}
      `)
      await runner().work()
      expect((await opened()).first).toMatchObject({ failure: 'interrupted', state: 'failed' })
    })

    test('is not asked for when the exam area was switched off meanwhile', async () => {
      await handedIn()
      whileReserving(() => payload.update({ collection: 'users', data: { exams: [] }, id: learner.id, overrideAccess: true }))
      await runner().work()
      expect(provider.last).toBeUndefined()
      expect((await opened()).first).toMatchObject({ failure: 'not-allowed', state: 'failed' })
    })

    test('of a letter that this server is working on is not taken back by it, however late it is', async () => {
      const id = await handedIn()
      provider.next = { outcome: 'answered', text: verdict('B1') }
      whileReserving(async () => {
        await run(sql`UPDATE "exam_submissions" SET "lease_until" = now() - interval '1 minute' WHERE "id" = ${id}`)
        await runner().work()
      })
      await runner().work()
      expect((await opened()).first!.state).toBe('done')
      expect(await usage()).toHaveLength(1)
    })

    test('that can not be stored leaves nothing of the letter in the log', async () => {
      await handedIn()
      provider.next = { outcome: 'answered', text: verdict('B1') }
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      await run(sql`CREATE FUNCTION "refuse_grade"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW."state" = 'done' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END $$`)
      await run(sql`CREATE TRIGGER "refuse_grade" BEFORE UPDATE ON "exam_submissions" FOR EACH ROW EXECUTE FUNCTION "refuse_grade"()`)
      try {
        await runner().work()
      } finally {
        await run(sql`DROP FUNCTION "refuse_grade" CASCADE`)
      }
      expect(logged).toHaveBeenCalled()
      expect(JSON.stringify(logged.mock.calls.map((said) => said.map(String)))).not.toMatch(/krank|Warum/)
    })

    test('that takes longer than its lease stays with the server that does it', async () => {
      let answer = () => {}
      const slow = new Promise<void>((resolve) => (answer = resolve))
      const prepare = provider.prepare.bind(provider)
      vi.spyOn(provider, 'prepare').mockImplementation((request) => {
        const prepared = prepare(request)
        return { ...prepared, send: async (signal) => (await slow, prepared.send(signal)) }
      })
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handedIn()
      const working = runner({ leaseMs: 300 }).work()
      await new Promise((resolve) => setTimeout(resolve, 900))
      await runner().work()
      expect((await opened()).first!.state).toBe('running')
      answer()
      await working
      expect((await opened()).first!.state).toBe('done')
      expect(await usage()).toHaveLength(1)
    })

    test('changes nothing more once the account is gone', async () => {
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handedIn()
      await payload.delete({ collection: 'users', id: learner.id, overrideAccess: true })
      await expect(runner().work()).resolves.toBeUndefined()
      expect(await payload.count({ collection: 'exam-submissions', where: { learner: { equals: learner.id } } })).toMatchObject({ totalDocs: 0 })
    })
  })

  describe('mistake cards (#147)', () => {
    const why = { english: 'The verb goes to the end.', german: 'Das Verb steht am Ende.' }
    const corrections = [
      { better: 'weil ich krank bin', importance: 'high', quote: 'weil ich bin krank', why },
      { better: 'Ich kann leider', importance: 'medium', quote: 'leider ich kann', why: { english: 'The verb comes second.', german: 'Das Verb steht an zweiter Stelle.' } },
    ]
    const graded = () => JSON.stringify({ ...JSON.parse(verdict('A2')), corrections })
    const topicIds: Record<string, number> = {}
    const words = { detail: 0, format: 0, mode: 'normal', style: '', text: 'Erklärt.', type: 'text', version: 1 }
    const explained = { root: { children: [{ children: [words], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }], direction: null, format: '', indent: 0, type: 'root', version: 1 } }

    beforeAll(async () => {
      // The dative is published but retired: learners no longer read it.
      const made = [['subordinate-clauses', 'Nebensätze', 'B1', 'active'], ['word-order', 'Satzstellung', 'A2', 'active'], ['alphabet', 'Das Alphabet', 'A1', 'active'], ['dative', 'Der Dativ', 'A2', 'archived']]
      for (const [order, [slug, name, cefrLevel, lifecycleStatus]] of made.entries()) {
        const { id } = await payload.create({
          collection: 'grammar-topics',
          data: { _status: 'published', cefrLevel, english: { explanations: [{ explanation: explained }] }, englishTitle: slug, lifecycleStatus, name, order, slug, summary: 'Erklärt.' } as never,
          draft: false,
        })
        topicIds[slug] = id
      }
    })

    /** The grade, and then the answer about the topics: the fake answers by what it is asked for. */
    const answering = (topics: (null | string)[] | 'refused') =>
      vi.spyOn(provider, 'next', 'get').mockImplementation(() =>
        provider.last?.purpose === 'explanation'
          ? topics === 'refused' ? { outcome: 'refused' } : { outcome: 'answered', text: JSON.stringify({ topics }) }
          : { outcome: 'answered', text: graded() },
      )
    const cards = async (account = learner) =>
      (await payload.find({ collection: 'review-cards', depth: 0, overrideAccess: true, pagination: false, sort: 'id', where: { learner: { equals: account.id } } })).docs

    test('each correction of a graded letter can become a card on the learner’s tap, with the topic that the AI named; the tap can be taken back', async () => {
      answering(['subordinate-clauses', 'relative-clauses'])
      const service = serviceOf(learner)
      const id = await handedIn(service)
      // Not before the grade.
      await service.practise(id, 0, null)
      expect(await cards()).toEqual([])
      await runner().work()

      expect((await usage()).map(({ purpose }) => purpose).sort()).toEqual(['explanation', 'grading'])
      const { first, topics } = await opened(service)
      const nebensaetze = { id: topicIds['subordinate-clauses'], name: 'Nebensätze', slug: 'subordinate-clauses' }
      // The AI named a topic that is not there for the second: none, and the learner may choose one of A2 and B1.
      expect(first!.practice).toEqual([
        { card: false, choosable: false, topic: nebensaetze },
        { card: false, choosable: true, topic: null },
      ])
      expect(topics).toEqual([
        { id: topicIds['subordinate-clauses'], name: 'Nebensätze' },
        { id: topicIds['word-order'], name: 'Satzstellung' },
      ])

      await Promise.all([service.practise(id, 0, topicIds['word-order']), service.practise(id, 0, null)])
      await service.practise(id, 1, topicIds['word-order'])
      // Nothing is made of what is not a correction of the learner's own graded letter, nor with a topic that is not offered.
      for (const [letter, index] of [[id, 2], [id, -1], [id, 0.5], [id + 1_000, 0], ['1', 0]] as const) await service.practise(letter, index, null)
      expect((await cards()).map(({ cardType, mistake, word, phrase }) => ({ cardType, mistake, phrase, word }))).toEqual([
        {
          cardType: 'mistake',
          mistake: { better: 'weil ich krank bin', passage: 'weil ich bin krank', source: `letter:${id}:0`, topic: topicIds['subordinate-clauses'], whyEnglish: why.english, whyGerman: why.german },
          phrase: null,
          word: null,
        },
        {
          cardType: 'mistake',
          mistake: { better: 'Ich kann leider', passage: 'leider ich kann', source: `letter:${id}:1`, topic: topicIds['word-order'], whyEnglish: 'The verb comes second.', whyGerman: 'Das Verb steht an zweiter Stelle.' },
          phrase: null,
          word: null,
        },
      ])
      expect((await opened(service)).first!.practice).toEqual([
        { card: true, choosable: false, topic: nebensaetze },
        { card: true, choosable: true, topic: { id: topicIds['word-order'], name: 'Satzstellung', slug: 'word-order' } },
      ])
      await service.practise(id, 1, topicIds.alphabet)
      expect((await cards())[1].mistake!.topic).toBeNull()

      // Somebody else can neither make one of it nor take one back.
      const otherAccount = await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
      const other = serviceOf(otherAccount)
      await other.practise(id, 0, null)
      expect(await cards(otherAccount)).toEqual([])
      await other.takeBack(id, 0)
      expect(await cards()).toHaveLength(2)

      await service.takeBack(id, 0)
      await service.takeBack(id, 0)
      expect((await cards()).map(({ mistake }) => mistake!.source)).toEqual([`letter:${id}:1`])
      expect((await opened(service)).first!.practice[0]).toEqual({ card: false, choosable: false, topic: nebensaetze })
    })

    test('a topic the learner chose while the AI was still naming them stays, on the card and on the page', async () => {
      answering(['subordinate-clauses', 'subordinate-clauses'])
      const service = serviceOf(learner)
      const id = await handedIn(service)
      // The tap comes after the grade, while the topics are asked for.
      const prepare = provider.prepare.bind(provider)
      vi.spyOn(provider, 'prepare').mockImplementation((request) => {
        const prepared = prepare(request)
        if (request.purpose !== 'explanation') return prepared
        return { ...prepared, send: async (signal) => (await service.practise(id, 1, topicIds['word-order']), prepared.send(signal)) }
      })
      await runner().work()

      expect((await cards()).map(({ mistake }) => mistake!.topic)).toEqual([topicIds['word-order']])
      expect((await opened(service)).first!.practice[1]).toEqual({
        card: true,
        choosable: false,
        topic: { id: topicIds['word-order'], name: 'Satzstellung', slug: 'word-order' },
      })
    })

    test('a retired topic is not sent to the AI, offered, named or chosen', async () => {
      answering(['dative', 'dative'])
      const service = serviceOf(learner)
      const id = await handedIn(service)
      await runner().work()

      expect(provider.last?.purpose).toBe('explanation')
      expect(JSON.stringify(provider.last?.messages)).not.toContain('dative')
      const { first, topics } = await opened(service)
      expect(topics.map(({ name }) => name)).toEqual(['Nebensätze', 'Satzstellung'])
      expect(first!.practice).toEqual([
        { card: false, choosable: true, topic: null },
        { card: false, choosable: true, topic: null },
      ])
      await service.practise(id, 0, topicIds.dative)
      expect((await cards())[0].mistake!.topic).toBeNull()
    })

    test('while the latest grade is on its way, asking for it reads no cards', async () => {
      answering([null, null])
      const service = serviceOf(learner)
      await handedIn(service)
      await runner().work()
      await service.beginSecond(task)
      const { second } = await opened(service)
      await service.handIn({ base: second!.revision, id: second!.id, letter: { plan, text: text.replace('weil ich bin krank', 'weil ich krank bin') }, revision: 's1' })
      // What the database is asked for the cards and the topics.
      const query = vi.spyOn((payload.db as unknown as { pool: { query: (...args: unknown[]) => unknown } }).pool, 'query')
      const practiceReads = () =>
        query.mock.calls.filter(([asked]) => /"mistake_source"|"grammar_topics"/.test(typeof asked === 'string' ? asked : String((asked as { text?: string }).text))).length

      const asked = await service.open(task, { whileGrading: 'skip-practice' })
      expect(asked!.second!.state).toBe('waiting')
      expect(asked!.first!.practice).toEqual([])
      expect(practiceReads()).toBe(0)
      // The grade is there: what is practised comes along again.
      await runner().work()
      query.mockClear()
      expect((await service.open(task, { whileGrading: 'skip-practice' }))!.first!.practice).toHaveLength(2)
      expect(practiceReads()).toBeGreaterThan(0)
    })

    test('a card stays when the letter is written again', async () => {
      answering([null, null])
      const service = serviceOf(learner)
      const id = await handedIn(service)
      await runner().work()
      await service.practise(id, 0, null)
      await service.beginSecond(task)
      const { second } = await opened(service)
      await service.handIn({ base: second!.revision, id: second!.id, letter: { plan, text: text.replace('weil ich bin krank', 'weil ich krank bin') }, revision: 's1' })
      await runner().work()
      await service.begin(task, 'practice')
      expect((await cards()).map(({ mistake }) => mistake!.source)).toEqual([`letter:${id}:0`])
    })

    test('without an answer about the topics there are none, and the learner may choose one', async () => {
      answering('refused')
      const service = serviceOf(learner)
      const id = await handedIn(service)
      await runner().work()
      const { first, topics } = await opened(service)
      expect(first!.practice).toEqual([
        { card: false, choosable: true, topic: null },
        { card: false, choosable: true, topic: null },
      ])
      expect(topics).toHaveLength(2)
      await service.practise(id, 0, topicIds['subordinate-clauses'])
      expect((await cards())[0].mistake!.topic).toBe(topicIds['subordinate-clauses'])
    })

    test('a letter without corrections asks nothing about topics', async () => {
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handedIn()
      await runner().work()
      expect((await usage()).map(({ purpose }) => purpose)).toEqual(['grading'])
      expect((await opened()).topics).toEqual([])
    })
  })

  describe('the second version', () => {
    const better = text.replace('weil ich bin krank', 'weil ich krank bin')

    test('begins with the first text, is graded too and compared, and only then comes the model letter', async () => {
      const service = serviceOf(learner)
      provider.next = { outcome: 'answered', text: verdict('A2') }
      await handedIn(service)
      // Not before the first has its grade.
      await service.beginSecond(task)
      expect((await opened()).second).toBeNull()
      await runner().work()
      await Promise.all([service.beginSecond(task), service.beginSecond(task)])

      const { model, second } = await opened()
      expect(second).toMatchObject({ plan, state: 'draft', text })
      expect(model).toBeNull()

      const sent = { id: second!.id, base: second!.revision }
      expect(await service.handIn({ ...sent, letter: { plan, text }, revision: 's1' })).toEqual({ kind: 'unchanged' })
      expect(await service.handIn({ ...sent, letter: { plan, text: better }, revision: 's2' })).toEqual({ kind: 'handed-in' })
      expect((await opened()).model).toBeNull()

      provider.next = { outcome: 'answered', text: verdict('B1', 'weil ich krank bin').replaceAll('weil ich bin krank', 'weil ich krank bin') }
      await runner().work()
      const view = await opened()
      expect(view.second).toMatchObject({ grade: { points: 16 }, state: 'done' })
      expect(view.comparison).toMatchObject({ change: 8 })
      expect(view.model).toMatchObject({ explanation: { english: expect.any(String), german: expect.any(String) }, text: expect.stringContaining('Nähkurs') })
      expect((await service.tasks())[0]).toMatchObject({ points: 16, status: 'done' })
    })

    test('leaves the letter free to be written anew, and the old one stays the learner’s', async () => {
      const service = serviceOf(learner, [])
      await handedIn(service)
      await service.begin(task, 'exam')
      expect(await opened(service)).toMatchObject({ earlier: [{ failure: 'not-allowed', text, version: 1 }], first: { state: 'draft', text: '' }, mode: 'exam', model: null, second: null })
      expect((await payload.find({ collection: 'exam-submissions', where: { learner: { equals: learner.id } } })).docs).toHaveLength(2)
    })
  })
})
