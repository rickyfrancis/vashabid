// @vitest-environment node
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
import type { StudyCheckService } from './service'

const letter = 'beispiel-heizung'
const text = `Sehr geehrte Damen und Herren,\n\nmeine Heizung ist kaput seit eine Woche. Mein Sohn friert, weil es ist kalt. Bitte reparieren Sie die Heizung bis Freitag. Ich bin am Montag zu Hause.\n\nMit freundlichen Grüßen\nAda`
const why = { english: 'Why.', german: 'Warum.' }
const judged = (level: string) => ({ level, quotes: ['meine Heizung ist kaput'], reason: why })
const verdict = (level: string, quote = 'weil es ist kalt') =>
  JSON.stringify({
    aboutTask: true,
    communication: judged(level),
    correctness: judged(level),
    corrections: [{ better: 'weil es kalt ist', importance: 'high', quote, why }],
    good: why,
    next: why,
    task: judged(level),
    vocabulary: judged(level),
  })

/** Letters written after a study letter and checked by AI (#264), on a real Postgres with the fake provider of AI. */
describe.skipIf(!process.env.DATABASE_URL)('checks of letters written after a study letter (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let provider: FakeProvider
  let ai: AiService
  let dailyRequests = 200
  let makeAi: () => AiService
  let serviceOf: (account: TestAccount, features?: 'ai'[]) => StudyCheckService
  let work: () => Promise<unknown>
  let learner: TestAccount
  let number = 0
  const checkSoon = vi.fn()

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('check264'))
    const [{ studyCheckServiceFor }, { GradingRunner }, { studyDesk }, { AiService: Service }] = await Promise.all([
      import('./service'),
      import('../../writing/runner'),
      import('./desk'),
      import('@/lib/ai/service'),
    ])
    const getPayload = async () => payload
    makeAi = () => new Service({ getPayload, limits: { dailyRequests, dailyUsd: 2, monthlyUsd: 1_000 }, provider })
    serviceOf = (account, features = ['ai']) =>
      studyCheckServiceFor({ accountStatus: 'active', features, id: account.id }, { ai, checkSoon, payload: getPayload })
    work = () => new GradingRunner({ ai, desk: studyDesk, payload: getPayload }).work()
    const copy = bundleCopy()
    copy.removeAudio()
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(async () => void (await close?.()))

  beforeEach(async () => {
    number += 1
    // The runner takes whatever waits: nothing of the test before.
    await run(sql`DELETE FROM "exam_study_attempts"`)
    checkSoon.mockReset()
    dailyRequests = 200
    provider = new FakeProvider()
    ai = makeAi()
    learner = await createAccount(payload, `Writer ${number}`, { exams: ['dtz-b1'], features: ['ai'] })
    await ai.giveConsent(learner, 'fake')
  })

  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute: (query: unknown) => Promise<unknown> } }).drizzle.execute(query)
  const opened = async (service = serviceOf(learner)) => (await service.open(letter))!
  const stored = () => payload.count({ collection: 'exam-study-attempts', where: { learner: { equals: learner.id } } }).then(({ totalDocs }) => totalDocs)

  test('a letter is kept as it was sent, checked in the background, and shown with its corrections', async () => {
    const service = serviceOf(learner)
    expect(await opened()).toEqual({ attempts: [], offer: { kind: 'agreed', provider: 'fake' } })
    expect(await service.check(letter, `${text}  `, 'take-0001')).toBe('sent')
    expect(checkSoon).toHaveBeenCalledTimes(1)
    expect((await opened()).attempts).toMatchObject([{ grade: null, state: 'waiting', text }])

    provider.next = { outcome: 'answered', text: verdict('B1') }
    await work()
    const [attempt] = (await opened()).attempts
    expect(attempt).toMatchObject({ failure: null, grade: { corrections: [{ better: 'weil es kalt ist' }], good: why, level: 'B1', points: 16 }, state: 'done' })
    expect(Math.abs(attempt.sentAt - Date.now())).toBeLessThan(60_000)
    const [document] = (await payload.find({ collection: 'exam-study-attempts', where: { learner: { equals: learner.id } } })).docs
    expect(document).toMatchObject({ gradingVersion: 'study-1', model: 'fake', provider: 'fake' })
    // Charged as a grading to the learner, and the study letter itself is not sent.
    expect((await payload.find({ collection: 'ai-usage', where: { learner: { equals: learner.id } } })).docs).toMatchObject([{ purpose: 'grading' }])
    expect(JSON.stringify(provider.last)).not.toContain('Seit einer Woche bleibt die Heizung')
  })

  test('the next version is another attempt; the same text again is not paid for twice', async () => {
    const service = serviceOf(learner)
    provider.next = { outcome: 'answered', text: verdict('A2') }
    await service.check(letter, text, 'take-0001')
    await work()
    expect(await service.check(letter, `\n${text.replace('kaput seit', 'kaput  seit')}`, 'take-0002')).toBe('unchanged')
    provider.next = { outcome: 'answered', text: verdict('B1') }
    expect(await service.check(letter, `${text}\nPS: Danke!`, 'take-0003')).toBe('sent')
    await work()
    expect((await opened()).attempts.map(({ grade }) => grade?.points)).toEqual([16, 8])
  })

  test('sent again after a lost answer it is kept once, and another one has to wait for it', async () => {
    const service = serviceOf(learner)
    expect(await service.check(letter, text, 'take-0001')).toBe('sent')
    expect(await service.check(letter, text, 'take-0001')).toBe('sent')
    expect(await service.check(letter, `${text}\nPS: Danke!`, 'take-0002')).toBe('busy')
    expect(await stored()).toBe(1)
  })

  test('two windows at once: one letter is checked and paid for', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, index) => serviceOf(learner).check(letter, text, `take-000${index}`)))
    expect(results.filter((kind) => kind === 'sent').length).toBeGreaterThanOrEqual(1)
    expect(await stored()).toBe(1)
  })

  test('one that failed waits while a later one is checked', async () => {
    const service = serviceOf(learner)
    provider.next = { outcome: 'refused' }
    await service.check(letter, text, 'take-0001')
    await work()
    const [{ id }] = (await opened()).attempts
    await service.check(letter, `${text}\nPS: Danke!`, 'take-0002')
    await service.again(id)
    expect((await opened()).attempts.map(({ state }) => state)).toEqual(['waiting', 'failed'])
  })

  test('what is no letter, no study letter or no name of an attempt is not taken', async () => {
    const service = serviceOf(learner)
    expect(await service.check(letter, 'Zu kurz.', 'take-0001')).toBe('too-short')
    for (const [key, sent, take] of [['gibt-es-nicht', text, 'take-0001'], [null, text, 'take-0001'], [letter, 5, 'take-0001'], [letter, 'wort '.repeat(5_000), 'take-0001'], [letter, text, 'x'], [letter, text, { a: 1 }]] as const) {
      expect(await service.check(key, sent, take)).toBe('not-taken')
    }
    expect(await service.open('gibt-es-nicht')).toBeNull()
    expect(await stored()).toBe(0)
  })

  test('without AI access or without the agreement nothing is sent, and the page is told why', async () => {
    expect((await opened(serviceOf(learner, []))).offer).toEqual({ kind: 'unavailable' })
    await serviceOf(learner, []).check(letter, text, 'take-0001')
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'not-allowed', state: 'failed' })

    await ai.withdrawConsent(learner)
    expect((await opened()).offer).toEqual({ kind: 'ask', provider: 'fake' })
    await serviceOf(learner).again((await opened()).attempts[0].id)
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'no-consent', state: 'failed' })
    await work()
    expect(provider.last).toBeUndefined()
    expect(checkSoon).not.toHaveBeenCalled()

    // Agreed after all: the same letter goes, under the same attempt.
    await ai.giveConsent(learner, 'fake')
    provider.next = { outcome: 'answered', text: verdict('B1') }
    expect(await serviceOf(learner).check(letter, text, 'take-0002')).toBe('sent')
    expect(checkSoon).toHaveBeenCalledTimes(1)
    await work()
    expect((await opened()).attempts).toMatchObject([{ state: 'done' }])
  })

  test('an agreement withdrawn while it waits is kept to', async () => {
    await serviceOf(learner).check(letter, text, 'take-0001')
    await ai.withdrawConsent(learner)
    await work()
    expect(provider.last).toBeUndefined()
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'no-consent', state: 'failed' })
  })

  test('the limit of the day holds, and a refusal or an answer that does not fit says so and can be tried again', async () => {
    provider.next = { outcome: 'refused' }
    await serviceOf(learner).check(letter, text, 'take-0001')
    await work()
    const [{ id }] = (await opened()).attempts
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'refused', state: 'failed' })

    // A quote that is not in the letter, twice.
    provider.next = { outcome: 'answered', text: verdict('B1', 'steht nicht da') }
    await serviceOf(learner).again(id)
    await work()
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'invalid-answer', grade: null, state: 'failed' })

    dailyRequests = 1
    ai = makeAi()
    await serviceOf(learner).again(id)
    await work()
    expect((await opened()).attempts[0]).toMatchObject({ failure: 'account-limit', state: 'failed' })
  })

  test('another learner sees none of it and can send none of it again', async () => {
    const other = await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1'], features: ['ai'] })
    await ai.withdrawConsent(learner)
    await serviceOf(learner).check(letter, text, 'take-0001')
    const [{ id }] = (await opened()).attempts
    await ai.giveConsent(learner, 'fake')
    await ai.giveConsent(other, 'fake')
    const theirs = serviceOf(other)
    expect((await theirs.open(letter))!.attempts).toEqual([])
    await theirs.again(id)
    expect((await opened()).attempts[0].state).toBe('failed')
    // The same name of an attempt is no clash between two learners.
    expect(await theirs.check(letter, text, 'take-0001')).toBe('sent')
    expect(await stored()).toBe(1)
  })

  test('a study letter that was taken away ends its check, and what was broken off is taken up again', async () => {
    await serviceOf(learner).check(letter, text, 'take-0001')
    // As a server that was restarted leaves it.
    await run(sql`UPDATE "exam_study_attempts" SET "state" = 'running', "lease" = 'gone', "claimed_at" = now() - interval '1 hour', "lease_until" = now() - interval '1 minute' WHERE "learner_id" = ${learner.id}`)
    provider.next = { outcome: 'answered', text: verdict('B1') }
    await work()
    expect(['done', 'failed']).toContain((await opened()).attempts[0].state)

    await serviceOf(learner).check(letter, `${text}\nPS: Danke!`, 'take-0002')
    await run(sql`UPDATE "exam_study_attempts" SET "letter_key" = 'gibt-es-nicht' WHERE "learner_id" = ${learner.id} AND "state" = 'waiting'`)
    await work()
    const { docs } = await payload.find({ collection: 'exam-study-attempts', where: { learner: { equals: learner.id }, letterKey: { equals: 'gibt-es-nicht' } } })
    expect(docs).toMatchObject([{ failure: 'failed', state: 'failed' }])
  })
})
