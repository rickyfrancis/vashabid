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
  let serviceOf: (account: TestAccount, features?: ('ai' | 'exam')[]) => WritingService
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
    serviceOf = (account, features = ['ai', 'exam']) =>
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
    learner = await createAccount(payload, `Writer ${number}`, { features: ['ai', 'exam'] })
    await ai.giveConsent(learner, 'fake')
  })

  const plan = { closing: 'Mit freundlichen Grüßen', greeting: 'Sehr geehrte Frau Lorenz', points: ['krank', 'eine Woche', '', ''] }
  const text = `Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin krank. Ich fehle eine Woche. Was kann ich zu Hause üben?\n\nMit freundlichen Grüßen\nAda`
  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)
  const usage = async () => (await payload.find({ collection: 'ai-usage', pagination: false, where: { learner: { equals: learner.id } } })).docs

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
    expect(await service.handIn({ id, known: [revision], letter: { plan, text: written }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
    return id
  }
  const opened = async (service = serviceOf(learner)) => (await service.open(task))!

  describe('a letter', () => {
    test('can be picked and read, without the model letter', async () => {
      const service = serviceOf(learner)
      expect(await service.tasks()).toEqual([{ id: task, points: null, status: 'new', topic: 'unterricht' }])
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
      expect(await service.save({ id, known: [revision], letter: { plan, text: 'Sehr' }, revision: 'r1' })).toEqual({ kind: 'saved' })
      expect((await opened(service)).first).toMatchObject({ plan, revision: 'r1', state: 'draft', text: 'Sehr' })
    })

    test('is saved when an earlier answer got lost on the way, and never over the text of another window', async () => {
      const service = serviceOf(learner)
      const { id, revision } = await begun(service)
      await service.save({ id, known: [revision], letter: { plan, text: 'eins' }, revision: 'r1' })
      // The window never heard that r1 was saved.
      expect(await service.save({ id, known: [revision, 'r1'], letter: { plan, text: 'eins zwei' }, revision: 'r2' })).toEqual({ kind: 'saved' })
      // Another window still knows the beginning only.
      expect(await service.save({ id, known: [revision], letter: { plan, text: 'anders' }, revision: 'x1' })).toEqual({ kind: 'other-copy' })
      expect((await opened(service)).first!.text).toBe('eins zwei')
    })

    test('of somebody else can be neither read, nor saved, nor handed in', async () => {
      const { id, revision } = await begun()
      const other = serviceOf(await createAccount(payload, `Other ${number}`, { features: ['ai', 'exam'] }))
      expect((await other.open(task))!.first).toBeNull()
      expect(await other.save({ id, known: [revision], letter: { plan, text: 'x' }, revision: 'x' })).toEqual({ kind: 'closed' })
      expect(await other.handIn({ id, known: [revision], letter: { plan, text }, revision: 'x' })).toEqual({ kind: 'closed' })
      provider.next = { outcome: 'answered', text: verdict('B1') }
      await handIn(id, revision)
      await runner().work()
      await other.gradeAgain(id)
      await other.beginSecond(task)
      expect((await opened()).first).toMatchObject({ state: 'done' })
      expect((await other.open(task))!.second).toBeNull()
    })
    const handIn = (id: number, revision: string) => serviceOf(learner).handIn({ id, known: [revision], letter: { plan, text }, revision: 'h' })

    test('is in the API for its learner only, without what the server keeps for itself, and nobody can write it there', async () => {
      const { id } = await begun()
      const other = await createAccount(payload, `Reader ${number}`, { features: ['ai', 'exam'] })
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

    test('once handed in can be changed no more', async () => {
      const id = await handedIn()
      expect(await serviceOf(learner).save({ id, known: ['r-end'], letter: { plan, text: 'late' }, revision: 'r9' })).toEqual({ kind: 'closed' })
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
      const view = await ungraded(serviceOf(learner, ['exam']))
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
      const service = serviceOf(learner, ['exam'])
      await handedIn(service)
      await service.beginSecond(task)
      const { second } = await opened(service)
      expect(second).toMatchObject({ state: 'draft', text })
    })

    test('too few words get 0 points by our own rule', async () => {
      await handedIn(serviceOf(learner), 'Hallo Frau Lorenz, ich bin krank.')
      expect((await opened()).first).toMatchObject({ grade: { points: 0, zero: 'too-short' }, state: 'done' })
      expect(gradeSoon).not.toHaveBeenCalled()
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
      expect(await payload.findByID({ collection: 'exam-submissions', id })).toMatchObject({ gradingVersion: '1', model: 'fake', provider: 'fake' })
      expect((await serviceOf(learner).tasks())[0]).toMatchObject({ points: 16, status: 'open' })
    })

    test('asks once more for an answer whose quote is not in the letter, and then gives up', async () => {
      const answers = [verdict('B1', 'Das steht nicht im Brief.'), verdict('A2')]
      vi.spyOn(provider, 'next', 'get').mockImplementation(() => ({ outcome: 'answered', text: answers.shift() ?? verdict('B1', 'nirgends') }))
      await handedIn()
      await runner().work()
      expect((await opened()).first).toMatchObject({ grade: { points: 8 }, state: 'done' })
      expect(await usage()).toHaveLength(2)

      const other = await createAccount(payload, `Unlucky ${number}`, { features: ['ai', 'exam'] })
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

      const sent = { id: second!.id, known: [second!.revision] }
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
      const service = serviceOf(learner, ['exam'])
      await handedIn(service)
      await service.begin(task, 'exam')
      expect(await opened(service)).toMatchObject({ first: { state: 'draft', text: '' }, mode: 'exam', model: null, second: null })
      expect((await payload.find({ collection: 'exam-submissions', where: { learner: { equals: learner.id } } })).docs).toHaveLength(2)
    })
  })
})
