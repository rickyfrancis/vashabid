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

  test('a correction of the check changes readiness at once', async () => {
    const id = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b' })
    expect(await evidence(learner)).toMatchObject([{ max: 4, points: 2 }])
    expect(await serviceOf(learner).correct(id, { 1: { right: 'c', showed: null, wrong: true } })).toBe(true)
    expect(await evidence(learner)).toMatchObject([{ max: 4, points: 1 }])
  })

  const reasonsOf = async (account: ApiAccount, id: number) => {
    const view = await serviceOf(account).view(id)
    if (view?.state !== 'finished') throw new Error(`not finished: ${view?.state}`)
    return { all: view.allReasons, own: view.reasons }
  }

  test('a wrong answer of a finished sheet can have one reason, the learner’s own', async () => {
    const id = await done(learner, ['hoeren-1', 'lesen-4'], { 1: 'a', 2: 'b', 37: 'richtig' }, { 2: 'a', 37: null })
    const service = serviceOf(learner)
    expect(await service.setReason(id, 2, 'too-fast')).toBe(true)
    // Another takes its place.
    expect(await service.setReason(id, 2, 'trap')).toBe(true)
    expect(await service.setReason(id, 3, 'unknown-word')).toBe(true)
    expect(await service.setReason(id, 37, 'misread')).toBe(true)
    expect((await reasonsOf(learner, id)).own).toEqual({ 2: 'trap', 3: 'unknown-word', 37: 'misread' })

    // Not one of an answer that is right, of a number the sheet has not, or a word of its own.
    expect(await service.setReason(id, 1, 'guessed')).toBe(false)
    expect(await service.setReason(id, 5, 'guessed')).toBe(false)
    expect(await service.setReason(id, 2, 'bad luck')).toBe(false)
    // Lesen has no recording that could be too fast.
    expect(await service.setReason(id, 37, 'too-fast')).toBe(false)
    expect(await serviceOf(other).setReason(id, 2, 'guessed')).toBe(false)

    expect(await service.setReason(id, 3, null)).toBe(true)
    expect((await reasonsOf(learner, id)).own).toEqual({ 2: 'trap', 37: 'misread' })
  })

  test('a sheet that is not finished takes no reason', async () => {
    const open = await begin(learner, ['hoeren-1'])
    await serviceOf(learner).handIn(open, {}, at('01'))
    expect(await serviceOf(learner).setReason(open, 1, 'guessed')).toBe(false)
  })

  test('a question a correction makes right loses its reason, on every sheet of the test', async () => {
    const first = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b' }, { 1: 'b' })
    const second = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b' }, {}, { now: at('02') })
    const service = serviceOf(learner)
    await service.setReason(first, 1, 'trap')
    await service.setReason(first, 3, 'guessed')
    await service.setReason(second, 1, 'misread')

    // After all, "a" was right.
    expect(await service.correct(first, { 1: { right: null, showed: 'b', wrong: false } })).toBe(true)
    expect((await reasonsOf(learner, first)).own).toEqual({ 3: 'guessed' })
    expect((await reasonsOf(learner, second)).own).toEqual({})
  })

  test('the reasons are counted over all finished sheets that are not left out', async () => {
    const first = await done(learner, ['hoeren-1'], {})
    const second = await done(learner, ['hoeren-2'], {}, {}, { name: 'Test 2' })
    const bad = await done(learner, ['lesen-1'], {}, {}, { name: 'Test 3' })
    const theirs = await done(other, ['hoeren-1'], {})
    const service = serviceOf(learner)
    await service.setReason(first, 1, 'trap')
    await service.setReason(first, 2, 'guessed')
    await service.setReason(second, 5, 'trap')
    await service.setReason(bad, 21, 'trap')
    await serviceOf(other).setReason(theirs, 1, 'trap')
    await service.setLeftOut(bad, true)

    expect((await reasonsOf(learner, first)).all).toEqual([{ count: 2, reason: 'trap' }, { count: 1, reason: 'guessed' }])
  })

  test('the Results page lists the finished sheets, the newest day first, and tells each Teil over time', async () => {
    const first = await done(learner, ['hoeren-1', 'lesen-4'], { 1: 'a', 2: 'b', 37: 'richtig' }, { 2: 'a' }, { name: 'Test 1', now: at('01') })
    const repeat = await done(learner, ['hoeren-1'], { 1: 'a' }, {}, { now: at('03') })
    const bad = await done(learner, ['hoeren-3'], {}, {}, { name: 'Test 2', now: at('02') })
    await serviceOf(learner).setLeftOut(bad, true)
    await begin(learner, ['lesen-1'], 'Test 3')
    await done(other, ['hoeren-2'], {})

    const results = await serviceOf(learner).results()
    expect(results.sheets).toMatchObject([
      { attemptNumber: 2, day: '2026-06-03', id: repeat, leftOut: false, parts: ['hoeren-1'], test: { name: 'Test 1' } },
      { attemptNumber: 1, day: '2026-06-02', id: bad, leftOut: true, parts: ['hoeren-3'], right: 0, test: { name: 'Test 2' }, total: 8 },
      { attemptNumber: 1, day: '2026-06-01', id: first, leftOut: false, parts: ['hoeren-1', 'lesen-4'], right: 2, total: 7 },
    ])
    expect(results.teile).toEqual([
      { ofLate: null, part: 'hoeren-1', points: [{ day: '2026-06-01', right: 1, sheet: first, total: 4 }] },
      { ofLate: null, part: 'lesen-4', points: [{ day: '2026-06-01', right: 1, sheet: first, total: 3 }] },
    ])

    // A correction changes the list and the picture at once.
    await serviceOf(learner).correct(first, { 1: { right: 'c', showed: null, wrong: true } })
    const corrected = await serviceOf(learner).results()
    expect(corrected.sheets.at(-1)).toMatchObject({ right: 1, total: 7 })
    expect(corrected.teile[0].points).toEqual([{ day: '2026-06-01', right: 0, sheet: first, total: 4 }])
  })
})
