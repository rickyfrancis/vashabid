// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { loadExampleCatalogue } from '@/lib/lid-import/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { Changes, GivenAnswers } from '../item-tasks/rules'
import type { LidService } from './service'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Answers as a page sends them, given at that time. */
const given = (answers: GivenAnswers, at: Date): Changes => Object.fromEntries(Object.entries(answers).map(([item, answer]) => [item, { answer, at: at.getTime() }]))

/** The test "Leben in Deutschland" as the real one (#152): its choice and its deadline, on a real Postgres with the invented example. */
describe.skipIf(!process.env.DATABASE_URL)('"Leben in Deutschland": the timed test (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => LidService
  let id: Record<string, number>
  let key: Map<number, string>
  const begun = new Date('2026-12-18T09:00:00Z')
  const after = (minutes: number) => new Date(begun.getTime() + minutes * 60_000)

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('lid_test'))
    api = restApi(payload)
    await loadExampleCatalogue(payload)
    const { docs } = await payload.find({ collection: 'lid-questions', depth: 0, overrideAccess: true, pagination: false })
    id = Object.fromEntries(docs.map(({ id: each, importKey }) => [importKey, each]))
    key = new Map(docs.map(({ answer, id: each }) => [each, answer]))
    const { lidServiceFor } = await import('./service')
    serviceOf = (account) => lidServiceFor({ accountStatus: 'active', id: account.id, role: 'learner' }, async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await api.account(`lid-tester-${made}`, 'learner')
    other = await api.account(`lid-other-${made}`, 'learner')
  })

  async function begin(service: LidService, at = begun) {
    await service.saveSettings({ date: null, state: 'bayern' })
    const test = await service.beginTest(at, Math.random)
    if (typeof test !== 'number') throw new Error(`No test: ${test}`)
    return test
  }

  test('a test needs the learner’s state', async () => {
    expect(await serviceOf(learner).beginTest(begun, Math.random)).toBe('no-state')
  })

  test('the general questions spread over the topics, then the state’s; 60 minutes held by the server; no key before the end', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const view = await service.test(test, after(1))
    if (view?.kind !== 'open') throw new Error('not open')
    // The example has 8 general questions and 1 of Bayern: all of them, the state's last.
    expect(view.questions.map(({ id: each }) => each).slice(0, 8).sort()).toEqual(Object.entries(id).flatMap(([name, each]) => (name.startsWith('allgemein-') ? [each] : [])).sort())
    expect(view.questions.at(-1)?.id).toBe(id['bayern-1'])
    expect(view.msLeft).toBe(59 * 60_000)
    expect(JSON.stringify(view)).not.toMatch(/"(answer|explanation|right|isRight|results)"/)

    // Beginning again, also twice at once, goes on with this one.
    expect(await Promise.all([service.beginTest(after(2), Math.random), service.beginTest(after(2), Math.random)])).toEqual([test, test])
    const { totalDocs } = await payload.count({ collection: 'exam-attempts', overrideAccess: true, where: { learner: { equals: learner.id } } })
    expect(totalDocs).toBe(1)
  })

  test('answers are kept until the time is up; then the test is handed in with them, and the score shows every wrong answer', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const view = await service.test(test, after(1))
    if (view?.kind !== 'open') throw new Error('not open')
    const questions = view.questions.map(({ id: each }) => each)
    // All right but the first two; the third left empty.
    const answers = Object.fromEntries(questions.map((each, index) => [index, index < 2 ? (key.get(each) === 'a' ? 'b' : 'a') : index === 2 ? null : key.get(each)!]))
    expect(await service.saveTest(test, given(answers, after(5)), after(5))).toMatchObject({ kind: 'open', msLeft: 55 * 60_000 })
    // Not an answer of this test: dropped.
    expect(await service.saveTest(test, given({ 0: 'e', 40: 'a' }, after(6)), after(6))).toMatchObject({ answers: { 0: answers[0] } })

    // Too late: nothing is taken any more.
    expect(await service.saveTest(test, given({ 2: key.get(questions[2])! }, after(61)), after(61))).toEqual({ kind: 'finished' })
    const result = await service.test(test, after(61))
    if (result?.kind !== 'finished') throw new Error('not finished')
    expect(result.score).toEqual({ naturalisation: true, passed: true, right: 6, total: 9 })
    expect(result.timeUp).toBe(true)
    expect(result.checked.filter(({ isRight }) => !isRight).map(({ given: answer, question, right }) => [question.id, answer, right])).toEqual(
      questions.slice(0, 3).map((each, index) => [each, answers[index], key.get(each)]),
    )
    expect((await service.recentTests()).map(({ id: each, score }) => [each, score.right])).toEqual([[test, 6]])
    // A new test may begin now.
    expect(await service.beginTest(after(62), Math.random)).not.toBe(test)
  })

  test('handing in early ends it; another learner can neither read, answer nor hand it in', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const stranger = serviceOf(other)
    expect(await stranger.test(test, after(1))).toBeNull()
    expect(await stranger.saveTest(test, given({ 0: 'a' }, after(1)), after(1))).toEqual({ kind: 'gone' })
    expect(await stranger.finishTest(test, {}, after(1))).toBe(false)

    expect(await service.finishTest(test, given({ 0: 'a' }, after(10)), after(10))).toBe(true)
    const result = await service.test(test, after(11))
    expect(result).toMatchObject({ kind: 'finished', timeUp: false })
    expect(await service.saveTest(test, given({ 1: 'a' }, after(12)), after(12))).toEqual({ kind: 'finished' })
    expect(await service.finishTest(test, {}, after(12))).toBe(false)
  })

  test('the cards, the tests and the settings go with the account: in its download, and deleted with it', async () => {
    const { createAccount, PASSWORD } = await import('@/features/account/test-support/accounts')
    const own = await createAccount(payload, `LiD Leaver ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
    const service = serviceOf({ id: own.id } as ApiAccount)
    const test = await begin(service)
    await service.saveTest(test, given({ 0: 'a' }, after(1)), after(1))
    // Cards are answered between tests, not during one.
    await service.finishTest(test, {}, after(2))
    const [card] = (await service.cards(after(2))).cards
    expect(await service.rateCard(card.card, key.get(card.question.id), 'good', 0, after(3))).toBe('recorded')

    const { AccountService } = await import('@/features/account/service')
    const account = new AccountService()
    let text = ''
    for await (const part of account.ownData({ accountStatus: 'active', id: own.id, role: 'learner' })) text += part
    const data = JSON.parse(text)
    expect(data.examProfile).toContainEqual(expect.objectContaining({ lidState: 'bayern' }))
    expect(data.examAttempts).toContainEqual(expect.objectContaining({ answers: { 0: 'a' }, id: test, kind: 'lid' }))
    expect(data.reviewCards.filter(({ cardType }: { cardType: string }) => cardType === 'question').length).toBeGreaterThan(0)
    expect(data.reviewLog).toContainEqual(expect.objectContaining({ question: card.question.id, rating: 'good' }))

    expect(await account.deleteOwnAccount(own, PASSWORD)).toEqual({ kind: 'deleted' })
    for (const collection of ['exam-attempts', 'exam-profiles', 'review-cards', 'review-logs'] as const) {
      expect((await payload.count({ collection, overrideAccess: true, where: { learner: { equals: own.id } } })).totalDocs, collection).toBe(0)
    }
  })

  test('during an open test nothing is checked, of its questions or others, as in the real test; afterwards it is again (fix 1)', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const [card] = (await service.cards(after(1))).cards
    expect(await service.checkQuestion(id['allgemein-1'], 'a', after(2))).toBe('during-test')
    expect(await service.checkQuestion(id['bayern-1'], 'c', after(2))).toBe('during-test')
    expect(await service.checkCard(card.card, 'a', after(2))).toBe('during-test')
    expect(await service.rateCard(card.card, key.get(card.question.id), 'known', 0, after(2))).toBe('refused')

    expect(await service.finishTest(test, {}, after(3))).toBe(true)
    expect(await service.checkQuestion(id['allgemein-1'], 'a', after(4))).toMatchObject({ isRight: true, right: 'a' })
    // And once its time is up, though nobody handed it in.
    const next = await begin(service, after(5))
    expect(await service.checkQuestion(id['allgemein-1'], 'a', after(66))).toMatchObject({ isRight: true })
    expect((await service.test(next, after(66)))?.kind).toBe('finished')
  })

  test('a test whose page was closed is handed in once its time is up: in the overview and in the download (fix 2)', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    await service.saveTest(test, given({ 0: 'a' }, after(1)), after(1))
    const overview = await service.overview(after(61))
    expect(overview.openTest).toBeNull()
    expect(overview.tests.map(({ id: each }) => each)).toEqual([test])

    const { createAccount } = await import('@/features/account/test-support/accounts')
    const own = await createAccount(payload, `LiD Closed ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
    const closed = serviceOf({ id: own.id } as ApiAccount)
    const hoursAgo = new Date(Date.now() - 2 * 60 * 60_000)
    const left = await begin(closed, hoursAgo)
    const { AccountService } = await import('@/features/account/service')
    let text = ''
    for await (const part of new AccountService().ownData({ accountStatus: 'active', id: own.id, role: 'learner' })) text += part
    const stored = JSON.parse(text).examAttempts.find(({ id: each }: { id: number }) => each === left)
    expect(stored.finishedAt).not.toBeNull()
    expect(stored.results).not.toBeNull()
  })

  test('emptying the state keeps the open test going; only a new one needs a state (fix 4)', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    await service.saveSettings({ date: null, state: null })
    expect(await service.beginTest(after(2), Math.random)).toBe(test)
    expect((await service.test(test, after(2)))?.kind).toBe('open')
    await service.finishTest(test, {}, after(3))
    expect(await service.beginTest(after(4), Math.random)).toBe('no-state')
  })

  test('a picture of a question in one of the learner’s tests stays, after a state change or the question’s retirement (fix 5)', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const pictured = id['allgemein-4']
    expect(await service.picture(pictured)).not.toBeNull()
    await payload.update({ collection: 'lid-questions', data: { lifecycleStatus: 'archived' }, id: pictured, overrideAccess: true })
    await service.saveSettings({ date: null, state: 'berlin' })
    try {
      expect(await service.picture(pictured)).not.toBeNull()
      expect((await service.test(test, after(1)))?.kind).toBe('open')
      // Not to somebody whose tests never had it.
      expect(await serviceOf(other).picture(pictured)).toBeNull()
    } finally {
      await payload.update({ collection: 'lid-questions', data: { lifecycleStatus: 'active' }, id: pictured, overrideAccess: true })
    }
  })

  test('the result list and the score agree, also once a right answer changed after the hand-in (fix 6)', async () => {
    const service = serviceOf(learner)
    const test = await begin(service)
    const view = await service.test(test, after(1))
    if (view?.kind !== 'open') throw new Error('not open')
    const answers = Object.fromEntries(view.questions.map(({ id: each }, index) => [index, key.get(each)!]))
    await service.finishTest(test, given(answers, after(2)), after(2))
    const changed = view.questions[0].id
    const before = key.get(changed)!
    await payload.update({ collection: 'lid-questions', data: { answer: (before === 'a' ? 'b' : 'a') as 'a' | 'b' }, id: changed, overrideAccess: true })
    try {
      const result = await service.test(test, after(3))
      if (result?.kind !== 'finished') throw new Error('not finished')
      expect(result.checked.filter(({ isRight }) => isRight).length).toBe(result.score.right)
      expect(result.score.right).toBe(view.questions.length)
      expect(result.checked[0]).toMatchObject({ given: before, isRight: true, right: before })
    } finally {
      await payload.update({ collection: 'lid-questions', data: { answer: before as 'a' }, id: changed, overrideAccess: true })
    }
  })
})
