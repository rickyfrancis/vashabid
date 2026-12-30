// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { PayloadReadinessEvidence } from '../readiness/evidence-repository'
import { asksOf } from './check'
import type { SheetService } from './service'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** How finished answer sheets count and what the learner says about them (#259), on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('results of answer sheets (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => SheetService
  let Evidence: typeof PayloadReadinessEvidence
  const at = (day: string) => new Date(`2026-06-${day}T10:00:00Z`)

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('sheets259'))
    api = restApi(payload)
    // Imported here: what reads the collections must load after the test's database is named.
    const { sheetServiceFor } = await import('./service')
    ;({ PayloadReadinessEvidence: Evidence } = await import('../readiness/evidence-repository'))
    serviceOf = (account) => sheetServiceFor({ id: account.id }, async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await api.account(`results-learner-${made}`, 'learner')
    other = await api.account(`results-other-${made}`, 'learner')
  })

  /** Starts a sheet of a book and returns its id. */
  async function begin(account: ApiAccount, parts: string[], name = 'Test 1', now = at('01')): Promise<number> {
    const started = await serviceOf(account).start({ entry: `Musterbuch ${name}`, name, parts }, now)
    if (started.kind !== 'begun') throw new Error(JSON.stringify(started))
    return started.sheet
  }

  /**
   * A finished sheet: these letters crossed, handed in, and checked with `wrong` marked wrong (with the right letter
   * where one is given). Every other answer is left right.
   */
  async function done(account: ApiAccount, parts: string[], answers: Record<number, string>, wrong: Record<number, null | string> = {}, { name = 'Test 1', now = at('01') } = {}) {
    const id = await begin(account, parts, name, now)
    const service = serviceOf(account)
    const marks = Object.fromEntries(Object.entries(answers).map(([number, answer]) => [number, { answer: { answer, filled: [], unsure: false }, at: now.getTime() }]))
    if ((await service.handIn(id, marks, now)) === 'checking') {
      const view = await service.view(id)
      if (view?.state !== 'checking') throw new Error(`not checking: ${view?.state}`)
      const asked = asksOf(view.parts, Object.fromEntries(Object.entries(view.marks.answers).map(([number, { answer }]) => [number, answer])), view.key)
      const said = Object.fromEntries(Object.entries(wrong).map(([number, right]) => [number, { answer: { right, wrong: true }, at: now.getTime() }]))
      await service.finish(id, said, asked, now)
    }
    return id
  }

  const evidence = (account: ApiAccount) => new Evidence({ id: account.id }, async () => payload).evidence()

  test('readiness takes a finished sheet’s Hören and Lesen each by their own questions', async () => {
    // Hören 1 (4 questions, one wrong) and Lesen 4 (3 questions, one left empty).
    await done(learner, ['hoeren-1', 'lesen-4'], { 1: 'a', 2: 'b', 3: 'c', 4: 'a', 37: 'richtig', 38: 'falsch' }, { 2: 'a' })
    await done(other, ['hoeren-2'], { 5: 'a' })
    // One that is only begun says nothing.
    await begin(learner, ['lesen-1'], 'Test 2')
    expect(await evidence(learner)).toEqual([
      { area: 'hoeren', day: '2026-06-01', first: true, kind: 'sheet', max: 4, points: 3 },
      { area: 'lesen', day: '2026-06-01', first: true, kind: 'sheet', max: 3, points: 2 },
    ])
  })

  test('a repeat is shown and does not count', async () => {
    await done(learner, ['hoeren-1'], { 1: 'a' })
    await done(learner, ['hoeren-1'], { 1: 'a' }, {}, { now: at('02') })
    expect((await evidence(learner)).map(({ day, first }) => `${day} ${first}`)).toEqual(['2026-06-01 true', '2026-06-02 false'])
  })

  test('a sheet left out counts nowhere until it is taken back, and only its learner can say so', async () => {
    const first = await done(learner, ['hoeren-1'], { 1: 'a' })
    const second = await done(learner, ['hoeren-1'], { 1: 'a' }, {}, { now: at('02') })
    expect(await serviceOf(other).setLeftOut(first, true)).toBe(false)
    expect(await evidence(learner)).toHaveLength(2)

    expect(await serviceOf(learner).setLeftOut(first, true)).toBe(true)
    // The repeat does not become the first try.
    expect((await evidence(learner)).map(({ day, first: counts }) => `${day} ${counts}`)).toEqual(['2026-06-02 false'])
    expect(await serviceOf(learner).view(first)).toMatchObject({ attemptNumber: 1, leftOut: true })
    expect(await serviceOf(learner).view(second)).toMatchObject({ attemptNumber: 2, leftOut: false })

    expect(await serviceOf(learner).setLeftOut(first, false)).toBe(true)
    expect(await evidence(learner)).toHaveLength(2)
  })

  test('only a finished sheet can be left out', async () => {
    const open = await begin(learner, ['hoeren-1'])
    expect(await serviceOf(learner).setLeftOut(open, true)).toBe(false)
    await serviceOf(learner).handIn(open, {}, at('01'))
    for (const nonsense of ['yes', 1, null]) expect(await serviceOf(learner).setLeftOut(open, nonsense)).toBe(false)
  })
})
