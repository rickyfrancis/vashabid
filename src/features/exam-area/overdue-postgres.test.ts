// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { aheadFixture, recordWrites, type AheadFixture } from '@/features/native-navigation/test-support/ahead-fixture'
import type { SessionUser } from '@/features/auth/types'
import type { Rehearsal } from './rehearsal'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))
// A hand-in asks for the letter's grade after the response; nobody grades here.
vi.mock('next/server', async (actual) => ({ ...(await actual<typeof import('next/server')>()), after: () => {} }))

/** An attempt whose time ran out while nobody looked: shown as handed in without storing it, stored when seen (#221). */
describe.skipIf(!process.env.DATABASE_URL)('overdue hand-ins (real Postgres)', () => {
  let fixture: AheadFixture
  let made = 0

  beforeAll(async () => {
    fixture = await aheadFixture('overdue221')
  }, 240_000)
  afterAll(() => fixture?.close())

  const learner = async (): Promise<SessionUser> => {
    made += 1
    const account = await fixture.addLearner(`overdue-learner-${made}`)
    return { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: ['ai'], id: account.id, role: 'learner' } as unknown as SessionUser
  }

  /** What Practise, Results and the overview "Leben in Deutschland" read of the learner's attempts. */
  async function shown(user: SessionUser, now: Date, rehearsal?: Rehearsal) {
    const get = async () => fixture.payload
    const { readingServiceFor } = await import('./reading/service')
    const { mockServiceFor } = await import('./mock/service')
    const { writingServiceFor } = await import('./writing/service')
    const { lidServiceFor } = await import('./lid/service')
    const { areasOf } = await import('./readiness/service')
    const reading = await readingServiceFor(user, get, rehearsal).items.overview(now)
    const mocks = mockServiceFor(user, { payload: get, rehearsal })
    const results = await mocks.results(now)
    return {
      forms: await mocks.forms(now),
      letters: await writingServiceFor(user, { payload: get, rehearsal }).tasks(),
      lid: await lidServiceFor(user, get, rehearsal).overview(now),
      mockViews: await Promise.all(results.map(({ id }) => mocks.view(id, now))),
      mocks: results,
      reading,
      readiness: await areasOf(user, now, get, rehearsal),
    }
  }

  test('what a page shows is what it shows once the hand-in is stored, and showing it writes nothing', async () => {
    const user = await learner()
    const now = new Date()
    const { handInOverdue, rehearseOverdue } = await import('./overdue')

    const recording = await recordWrites(fixture.payload)
    let before: Awaited<ReturnType<typeof shown>>
    try {
      before = await shown(user, now, await rehearseOverdue(user, now, async () => fixture.payload))
      expect(recording.writes).toEqual([])
    } finally {
      recording.stop()
    }
    // Handed in: the reading task, the test and the mock exam are over, with their marks.
    expect(before.reading.open).toEqual([])
    expect(before.lid.openTest).toBeNull()
    expect(before.lid.tests).toHaveLength(1)
    expect(before.forms.open).toBeNull()
    expect(before.mocks).toHaveLength(1)
    expect(before.readiness.length).toBeGreaterThan(0)
    // The letter of the mock waits for its grade.
    expect(before.mockViews[0]).toMatchObject({ kind: 'result', result: { schreiben: { kind: 'grading' } } })

    await handInOverdue(user, new Date(), { payload: async () => fixture.payload })
    expect(await shown(user, now)).toEqual(before)
  }, 120_000)

  test('handing in is safe to repeat and twice at once: each attempt ends once, at its deadline', async () => {
    const user = await learner()
    const { handInOverdue } = await import('./overdue')
    const how = { payload: async () => fixture.payload }

    await Promise.all([handInOverdue(user, new Date(), how), handInOverdue(user, new Date(), how)])
    const ended = async () =>
      (await fixture.payload.find({ collection: 'exam-attempts', depth: 0, overrideAccess: true, pagination: false, sort: 'id', where: { learner: { equals: user.id } } })).docs.map(({ deadline, finishedAt, kind }) => ({ deadline, finishedAt, kind }))
    const first = await ended()
    expect(first.map(({ kind }) => kind).sort()).toEqual(['items', 'lid', 'mock'])
    for (const { finishedAt } of first) expect(new Date(finishedAt!).getTime()).toBeLessThan(Date.now() - 86_400_000)

    await handInOverdue(user, new Date(), how)
    expect(await ended()).toEqual(first)
    const { docs: letters } = await fixture.payload.find({ collection: 'exam-submissions', depth: 0, overrideAccess: true, pagination: false, where: { learner: { equals: user.id } } })
    expect(letters.map(({ state }) => state)).toEqual(['waiting'])
  }, 120_000)

  test('a test handed in while a page is rehearsing it is listed once', async () => {
    const user = await learner()
    const now = new Date()
    const { handInOverdue, rehearseOverdue } = await import('./overdue')
    const { lidServiceFor } = await import('./lid/service')
    const rehearsal = await rehearseOverdue(user, now, async () => fixture.payload)
    await handInOverdue(user, now, { payload: async () => fixture.payload })
    expect((await lidServiceFor(user, async () => fixture.payload, rehearsal).overview(now)).tests).toHaveLength(1)
  }, 120_000)
})
