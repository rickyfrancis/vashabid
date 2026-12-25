// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import type { AiService } from '@/lib/ai/service'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { WritingService } from '../service'
import { parseCsv } from './csv'

/** A letter for a person to rate (#157), on a real Postgres with the example's letter task. */
describe.skipIf(!process.env.DATABASE_URL)("a person's points (real Postgres)", () => {
  let payload: Payload
  let close: () => Promise<void>
  let task: number
  let provider: FakeProvider
  let ai: AiService
  let makeAi: () => AiService
  let serviceOf: (account: TestAccount, features?: 'ai'[]) => WritingService
  let grader: () => { work: () => Promise<void> }
  let learner: TestAccount
  let number = 0

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('person157'))
    const [{ writingServiceFor }, { AiService: Service }, { GradingRunner }] = await Promise.all([import('../service'), import('@/lib/ai/service'), import('../runner')])
    const getPayload = async () => payload
    makeAi = () => new Service({ getPayload, limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 1_000 }, provider })
    serviceOf = (account, features = ['ai']) =>
      writingServiceFor({ accountStatus: 'active', features, id: account.id }, { ai, gradeSoon: () => {}, payload: getPayload, readSoon: () => {} })
    grader = () => new GradingRunner({ ai, payload: getPayload })
    const copy = bundleCopy()
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', where: { importKey: { equals: 'beispiel-schreiben' } } })
    task = docs[0].id
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(async () => await close?.())

  beforeEach(async () => {
    number += 1
    provider = new FakeProvider()
    ai = makeAi()
    learner = await createAccount(payload, `Rated ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
    await ai.giveConsent(learner, 'fake')
  })

  const plan = { closing: '', greeting: '', points: ['', '', '', ''] }
  const text = 'Sehr geehrte Frau Lorenz,\n\nleider ich kann nächste Woche nicht kommen, weil ich bin krank. Ich fehle eine Woche. Was kann ich zu Hause üben?\n\nMit freundlichen Grüßen'
  const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: 'Why.', german: 'Warum.' } })
  /** The AI's verdict: B1 clearly for the task (5), B1 (4), A2 (2) and A2 clearly (3): 14 points. */
  const verdict = JSON.stringify({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') })
  const opened = async (service: WritingService) => (await service.open(task))!

  /** Makes a letter the letter of a mock exam (#151), as the mock begins it. */
  async function ofAMock(letter: number, who: TestAccount = learner) {
    const { id } = await payload.create({ collection: 'exam-attempts', data: { exam: 'dtz-b1', day: '2026-06-01T00:00:00.000Z', kind: 'speaking', learner: who.id }, overrideAccess: true })
    await payload.db.updateOne({ collection: 'exam-submissions', data: { mock: id }, id: letter })
  }

  async function handedIn(service = serviceOf(learner), graded = true) {
    await service.begin(task, 'practice')
    const { id, revision } = (await opened(service)).first!
    expect(await service.handIn({ base: revision, id, letter: { plan, text }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
    if (graded) {
      provider.next = { outcome: 'answered', text: verdict }
      await grader().work()
    }
    return id
  }
  const entered = {
    notes: { communication: '', correctness: 'Wortstellung nach weil', task: 'Alle Punkte da', vocabulary: '' },
    points: { communication: 4, correctness: 1, task: 4, vocabulary: 3 },
    role: 'teacher',
  }

  test("a mock exam's letter takes no points from a person: its result is the mock's (#151)", async () => {
    const letter = await handedIn()
    await ofAMock(letter)
    expect(await serviceOf(learner).enterPoints(letter, entered)).toBe(false)
  })

  test('are entered per criterion with a note and the role of whoever rated, and shown beside the AI grade with the difference', async () => {
    const service = serviceOf(learner)
    const letter = await handedIn(service)
    expect(await service.enterPoints(letter, entered)).toBe(true)

    const { first } = await opened(service)
    expect(first!.personPoints).toEqual({
      ai: 14,
      criteria: [
        { ai: 5, criterion: 'task', difference: -1, note: 'Alle Punkte da', points: 4 },
        { ai: 4, criterion: 'communication', difference: 0, note: '', points: 4 },
        { ai: 2, criterion: 'correctness', difference: -1, note: 'Wortstellung nach weil', points: 1 },
        { ai: 3, criterion: 'vocabulary', difference: 0, note: '', points: 3 },
      ],
      level: 'A2',
      points: 12,
      role: 'teacher',
    })
    // Nothing that names the person.
    expect(JSON.stringify(first!.personPoints)).not.toMatch(/name/i)
  })

  test("keep the letter's date and its place among the tasks (review 1)", async () => {
    const service = serviceOf(learner)
    const letter = await handedIn(service)
    const before = (await opened(service)).first!.savedAt
    await new Promise((resolve) => setTimeout(resolve, 20))
    await service.enterPoints(letter, entered)
    expect((await opened(service)).first!.savedAt).toBe(before)
  })

  test('count as the points of the letter where they exist', async () => {
    const service = serviceOf(learner)
    const letter = await handedIn(service)
    expect((await service.tasks())[0].points).toBe(14)
    await service.enterPoints(letter, entered)
    expect((await service.tasks())[0]).toMatchObject({ points: 12, pointsBy: 'person' })
  })

  test('are entered again in place of the earlier ones, also for a letter without an AI grade', async () => {
    const service = serviceOf(learner, [])
    const letter = await handedIn(service, false)
    await service.enterPoints(letter, entered)
    expect(await service.enterPoints(letter, { ...entered, points: { ...entered.points, task: 5 }, role: 'examiner' })).toBe(true)
    const { personPoints } = (await opened(service)).first!
    expect(personPoints).toMatchObject({ ai: null, points: 13, role: 'examiner' })
    expect(personPoints!.criteria[0]).toEqual({ ai: null, criterion: 'task', difference: null, note: 'Alle Punkte da', points: 5 })
    expect((await service.tasks())[0]).toMatchObject({ points: 13, pointsBy: 'person' })
  })

  test('are refused for a letter being written, of somebody else, out of range, of an unknown role or with a long note', async () => {
    const service = serviceOf(learner)
    await service.begin(task, 'practice')
    const draft = (await opened(service)).first!.id
    expect(await service.enterPoints(draft, entered)).toBe(false)
    const letter = await handedIn(serviceOf(await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })))
    expect(await service.enterPoints(letter, entered)).toBe(false)

    // The draft handed in: only what is wrong about the points stops them now.
    const mine = await handedIn(service)
    expect(mine).toBe(draft)
    for (const wrong of [
      { ...entered, points: { ...entered.points, task: 6 } },
      { ...entered, points: { ...entered.points, task: 2.5 } },
      { ...entered, points: { communication: 4, correctness: 1, task: 4 } },
      { ...entered, role: 'neighbour' },
      { ...entered, notes: { ...entered.notes, task: 'x'.repeat(301) } },
      { ...entered, name: 'Frau Beispiel' },
      null,
    ]) {
      expect(await service.enterPoints(mine, wrong)).toBe(false)
    }
    expect((await opened(service)).first!.personPoints).toBeNull()
  })

  test('the sheet has the task, the letter and the grade, only for the learner and only once the letter is handed in', async () => {
    const service = serviceOf(learner)
    await service.begin(task, 'practice')
    const draft = (await opened(service)).first!.id
    expect(await service.sheet(draft)).toBeNull()
    const letter = await handedIn(service)
    const sheet = await service.sheet(letter)
    expect(sheet).toMatchObject({ grade: { points: 14 }, task: { points: expect.arrayContaining([expect.any(String)]), situation: expect.stringContaining('Frau Lorenz') }, text })
    expect(await serviceOf(await createAccount(payload, `Stranger ${number}`, { exams: ['dtz-b1', 'lid'], features: [] })).sheet(letter)).toBeNull()
  })

  describe('for an admin, as CSV', () => {
    const csv = async (user: unknown) => {
      const { ratingsEndpoint } = await import('../../../../../collections/endpoints/ratings')
      return ratingsEndpoint.handler({ payload, user } as never)
    }
    const rowsOf = (text: string) => {
      const [head, ...rows] = parseCsv(text).filter((row) => row.length > 1)
      return rows.map((row) => Object.fromEntries(head.map((name, index) => [name, row[index]])))
    }

    test("lists the letters with a person's points beside the AI's and the differences, without the learner", async () => {
      const letter = await handedIn()
      await serviceOf(learner).enterPoints(letter, entered)
      const admin = (await payload.find({ collection: 'users', where: { role: { equals: 'admin' } } })).docs[0]
      const answer = await csv({ ...admin, collection: 'users' })
      expect([answer.status, answer.headers.get('content-type'), answer.headers.get('cache-control')]).toEqual([200, 'text/csv; charset=utf-8', 'private, no-store'])
      expect(answer.headers.get('content-disposition')).toBe('attachment; filename="letter-ratings.csv"')
      const body = await answer.text()
      expect(body).not.toContain(learner.email)
      expect(body).not.toMatch(/Rated \d/)
      const row = rowsOf(body).find((each) => each.letter === String(letter))!
      expect(row).toMatchObject({
        ai_correctness: '2', ai_level: 'A2', ai_points: '14', ai_task: '5', difference: '-2', difference_correctness: '-1', difference_task: '-1',
        note_correctness: 'Wortstellung nach weil', person_correctness: '1', person_level: 'A2', person_points: '12', person_task: '4',
        rated_by: 'teacher', text, version: '1',
      })
      expect(row.situation).toContain('Frau Lorenz')
      expect(row.task_points.split(' | ')).toHaveLength(4)
      expect(Object.keys(row)).not.toContain('learner')
    })

    test('has only letters with an AI grade, no too-short one, and only of learners whose consent holds (review 1)', async () => {
      const admin = (await payload.find({ collection: 'users', where: { role: { equals: 'admin' } } })).docs[0]
      const lettersIn = async () => rowsOf(await (await csv({ ...admin, collection: 'users' })).text()).map(({ letter }) => Number(letter))

      const graded = await handedIn()
      await serviceOf(learner).enterPoints(graded, entered)
      // Without an AI grade: nothing to compare. Its learner agreed, so only the missing grade keeps it out (fix 2).
      const noAi = await createAccount(payload, `No AI ${number}`, { exams: ['dtz-b1', 'lid'], features: [] })
      await ai.giveConsent(noAi, 'fake')
      const ungraded = await handedIn(serviceOf(noAi, []), false)
      await serviceOf(noAi, []).enterPoints(ungraded, entered)
      // Too short: its 0 is our rule, not the AI's.
      const brief = await createAccount(payload, `Brief ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
      await ai.giveConsent(brief, 'fake')
      const short = serviceOf(brief)
      await short.begin(task, 'practice')
      const { id: shortLetter, revision } = (await opened(short)).first!
      expect(await short.handIn({ base: revision, id: shortLetter, letter: { plan, text: 'Liebe Frau Lorenz, ich bin krank.' }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
      await short.enterPoints(shortLetter, entered)

      const listed = await lettersIn()
      expect(listed).toContain(graded)
      expect(listed).not.toContain(ungraded)
      expect(listed).not.toContain(shortLetter)

      // A learner who withdrew their consent: their letter is not sent anywhere again.
      await ai.withdrawConsent(learner)
      expect(await lettersIn()).not.toContain(graded)
    })

    test('is for admins only', async () => {
      expect((await csv({ ...(await payload.findByID({ collection: 'users', id: learner.id })), collection: 'users' })).status).toBe(403)
      expect((await csv(null)).status).toBe(403)
    })
  })
})
