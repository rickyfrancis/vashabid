// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { PayloadExamAttempts } from '../attempts-repository'
import type { Paper } from './paper'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Practice exams on paper (#136) on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('the points of practice exams (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let of: (account: ApiAccount) => PayloadExamAttempts
  const paper: Paper = { day: '2026-06-01', name: 'Satz 1', points: { 'hoeren-lesen': 33, schreiben: null, sprechen: 74.5 } }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('papers136'))
    const { PayloadExamAttempts: Attempts } = await import('../attempts-repository')
    of = (account) => new Attempts({ id: account.id }, async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await restApi(payload).account(`paper-learner-${made}`, 'learner')
    other = await restApi(payload).account(`paper-other-${made}`, 'learner')
  })

  test('are kept as typed: half points, an empty part and a 0 apart; the latest first', async () => {
    await of(learner).savePaper(null, paper)
    await of(learner).savePaper(null, { day: '2026-06-03', name: null, points: { 'hoeren-lesen': 0, schreiben: 0, sprechen: 0 } })
    await of(learner).savePaper(null, { ...paper, name: 'the same day' })

    const papers = await of(learner).findPapers()
    expect(papers.map(({ day, name, points }) => ({ day, name, points }))).toEqual([
      { day: '2026-06-03', name: null, points: { 'hoeren-lesen': 0, schreiben: 0, sprechen: 0 } },
      { ...paper, name: 'the same day' },
      paper,
    ])
  })

  test('can be corrected, emptied and deleted', async () => {
    await of(learner).savePaper(null, paper)
    const [{ id }] = await of(learner).findPapers()
    const corrected: Paper = { day: '2026-05-30', name: null, points: { 'hoeren-lesen': null, schreiben: 12, sprechen: 75 } }
    expect(await of(learner).savePaper(id, corrected)).toBe(true)
    expect(await of(learner).findPapers()).toEqual([{ ...corrected, id }])
    expect(await of(learner).deletePaper(id)).toBe(true)
    expect(await of(learner).findPapers()).toEqual([])
    expect(await of(learner).savePaper(id, paper)).toBe(false)
    expect(await of(learner).findPapers()).toEqual([])
  })

  test('of another account can be neither read, nor corrected, nor deleted', async () => {
    await of(learner).savePaper(null, paper)
    const [{ id }] = await of(learner).findPapers()
    expect(await of(other).findPapers()).toEqual([])
    expect(await of(other).savePaper(id, { ...paper, name: 'mine' })).toBe(false)
    expect(await of(other).deletePaper(id)).toBe(false)
    expect(await of(learner).findPapers()).toEqual([{ ...paper, id }])
  })

  test('a finished speaking task is no practice exam, and is not deleted as one', async () => {
    const { id } = await payload.create({ collection: 'exam-attempts', data: { exam: 'dtz-b1', day: '2026-06-01T00:00:00.000Z', kind: 'speaking', learner: learner.id }, overrideAccess: true })
    expect(await of(learner).findPapers()).toEqual([])
    expect(await of(learner).deletePaper(id)).toBe(false)
    expect(await of(learner).savePaper(id, paper)).toBe(false)
  })
})
