// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import { asksOf } from './check'
import type { SheetService } from './service'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Invented video ids of 11 characters. */
const VIDEO = 'abcDEF12_-3'
const nobody = { birthDate: '', centre: '', firstName: '', surname: '', town: '' }
const maria = { birthDate: '1992-06-28', centre: 'Musterprüfstelle', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' }

/** The answer sheet for a test from outside (#256), on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('answer sheets (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => SheetService
  const at = (time: string) => new Date(`2026-06-${time}Z`)
  const morning = at('01T10:00:00')

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('sheets256'))
    api = restApi(payload)
    const { sheetServiceFor } = await import('./service')
    serviceOf = (account) => sheetServiceFor({ id: account.id }, async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await api.account(`sheets-learner-${made}`, 'learner')
    other = await api.account(`sheets-other-${made}`, 'learner')
  })

  const count = async (collection: 'exam-attempts' | 'exam-outside-tests', account: ApiAccount) =>
    (await payload.count({ collection, overrideAccess: true, where: { learner: { equals: account.id } } })).totalDocs

  /** A crossed box as a page sends it, given at that time. */
  const mark = (answer: null | string, when: Date | number = morning, filled: string[] = [], unsure = false) => ({ answer: { answer, filled, unsure }, at: Number(when) })
  /** Crosses for these numbers. */
  const crosses = (answers: Record<number, null | string>, when = morning) => Object.fromEntries(Object.entries(answers).map(([number, answer]) => [number, mark(answer, when)]))

  /** A statement of the check as a page sends it. */
  const says = (statements: Record<number, null | { right: null | string; wrong: boolean }>, when = morning) =>
    Object.fromEntries(Object.entries(statements).map(([number, answer]) => [number, { answer, at: when.getTime() }]))
  const wrong = (right: null | string = null) => ({ right, wrong: true })
  const right = { right: null, wrong: false }

  /** A sheet that has these crosses and is handed in and checked with these statements. */
  async function done(account: ApiAccount, parts: string[], answers: Record<number, null | string>, said: Record<number, ReturnType<typeof wrong> | typeof right> = {}, more: Record<string, unknown> = {}, now = morning) {
    const id = await begin(account, parts, more, now)
    const service = serviceOf(account)
    if ((await service.handIn(id, crosses(answers, now), now)) === 'checking') await finish(account, id, says(said, now), now)
    return id
  }

  /** The numbers the page of a check that is opened now asks about. */
  async function asks(account: ApiAccount, id: number): Promise<number[]> {
    const view = await serviceOf(account).view(id)
    return view?.state === 'checking' ? asksOf(view.parts, Object.fromEntries(Object.entries(view.marks.answers).map(([number, { answer }]) => [number, answer])), view.key) : []
  }

  /** Ends the check from a page that is opened now. */
  const finish = async (account: ApiAccount, id: number, statements: ReturnType<typeof says> = {}, now = morning) => serviceOf(account).finish(id, statements, await asks(account, id), now)

  const viewOf = async (account: ApiAccount, id: number) => {
    const view = await serviceOf(account).view(id)
    if (view?.state !== 'finished') throw new Error(`not finished: ${view?.state}`)
    return view
  }

  const stored = async (id: number) => payload.findByID({ collection: 'exam-attempts', depth: 0, id, overrideAccess: true })

  /** Starts a sheet and returns its id. */
  async function begin(account: ApiAccount, parts: string[], more: Record<string, unknown> = {}, now = morning): Promise<number> {
    const started = await serviceOf(account).start({ ...maria, entry: `https://youtu.be/${VIDEO}`, name: 'Hören 3', parts, ...more }, now)
    if (started.kind !== 'begun' && started.kind !== 'open') throw new Error(JSON.stringify(started))
    return started.sheet
  }

  test('keeps the moment in the video with each answer, also past the hand-in, and leaves it where the player was not running (#257)', async () => {
    const id = await begin(learner, ['hoeren-1'])
    const service = serviceOf(learner)
    const at = (answer: string, videoAt: number | undefined, when: number) => ({ answer: { answer, filled: [], unsure: false, videoAt }, at: when })
    await service.save(id, { '1': at('a', 75, 1000), '2': at('b', undefined, 1000) }, morning)
    expect(await service.save(id, {}, morning)).toMatchObject({ answers: { '1': { answer: 'a', videoAt: 75 }, '2': { answer: 'b' } } })
    expect((await stored(id)).sheet).toMatchObject({ videoAt: { '1': 75 } })

    // Crossed anew: the newer moment counts.
    await service.save(id, { '1': at('c', 140, 2000), '3': at('a', 205, 2000) }, morning)
    await service.handIn(id, { '3': at('a', 205, 3000) }, morning)
    const view = await service.view(id)
    expect(view!.marks.answers).toMatchObject({ '1': { answer: 'c', videoAt: 140 }, '3': { answer: 'a', videoAt: 205 } })
    expect(view!.marks.answers['2']).not.toHaveProperty('videoAt')
  })

  describe('starting one', () => {
    test('fills the head in from what was typed, with the day in Germany and a number of seven digits', async () => {
      // 23:30 UTC on the last of May is already June in Germany.
      const id = await begin(learner, ['hoeren-1', 'hoeren-2'], {}, new Date('2026-05-31T23:30:00Z'))
      expect(await serviceOf(learner).view(id)).toMatchObject({
        header: { birthDate: '1992-06-28', centre: 'Musterprüfstelle', day: '2026-06-01', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' },
        look: 'teal',
        number: String(id).padStart(7, '0'),
        parts: ['hoeren-1', 'hoeren-2'],
        signedAt: null,
        state: 'answering',
        test: { name: 'Hören 3', prepared: false, source: 'youtube', videoId: VIDEO },
      })
    })

    test('keeps the details for the next sheet, leaves empty ones empty, and does not change old sheets', async () => {
      const first = await begin(learner, ['hoeren-1'])
      expect((await serviceOf(learner).startPage()).details).toEqual(maria)
      const second = await begin(learner, ['lesen-1'], { ...nobody, surname: 'Muster' })
      expect((await serviceOf(learner).view(second))!.header).toMatchObject({ birthDate: '', centre: '', firstName: '', surname: 'Muster', town: '' })
      expect((await serviceOf(learner).view(first))!.header).toMatchObject({ firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' })
      // The town stays suggested when the last sheet has none.
      expect((await serviceOf(learner).startPage()).details).toEqual({ ...nobody, surname: 'Muster', town: 'Musterstadt' })
    })

    test('continues the open sheet of the same test and parts, however its link is written, also on two taps at once', async () => {
      const service = serviceOf(learner)
      const input = { ...maria, entry: `https://youtu.be/${VIDEO}`, name: 'Hören 3', parts: ['hoeren-2', 'hoeren-1'] }
      const [first, second] = await Promise.all([service.start(input, morning), service.start(input, morning)])
      expect([first.kind, second.kind].sort()).toEqual(['begun', 'open'])
      expect(first).toMatchObject({ sheet: (second as { sheet: number }).sheet })
      const again = await service.start({ ...input, entry: `https://www.youtube.com/watch?v=${VIDEO}&t=42`, name: 'another name', parts: ['hoeren-1', 'hoeren-2'] }, at('02T10:00:00'))
      expect(again).toEqual({ kind: 'open', sheet: (first as { sheet: number }).sheet })
      expect(await count('exam-outside-tests', learner)).toBe(1)
      expect(await count('exam-attempts', learner)).toBe(1)

      // Other parts of the same test are another sheet, of the same test.
      const lesen = await begin(learner, ['lesen-1'])
      expect(lesen).not.toBe((first as { sheet: number }).sheet)
      expect(await count('exam-outside-tests', learner)).toBe(1)
    })

    test('takes a test again by its id, with its own name', async () => {
      const first = await serviceOf(learner).view(await begin(learner, ['hoeren-1']))
      const started = await serviceOf(learner).start({ ...maria, parts: ['lesen-1'], test: first!.test.id }, morning)
      expect(started.kind).toBe('begun')
      expect(await count('exam-outside-tests', learner)).toBe(1)
    })

    test.each([
      ['no link or book', { entry: '  ' }, 'entry'],
      ['an address that is no page', { entry: 'javascript:alert(1)' }, 'entry'],
      ['no name of the test', { name: ' ' }, 'name'],
      ['a name that is too long', { name: 'x'.repeat(121) }, 'name'],
      ['no part', { parts: [] }, 'parts'],
      ['a part that is not on the sheet', { parts: ['schreiben'] }, 'parts'],
      ['a birth date that is no day', { birthDate: '1992-02-30' }, 'birthDate'],
      ['a birth date after today', { birthDate: '2027-01-01' }, 'birthDate'],
      ['a surname that is too long', { surname: 'x'.repeat(61) }, 'surname'],
      ['a town that is too long', { town: 'x'.repeat(101) }, 'town'],
    ])('refuses %s', async (_what, wrong, field) => {
      const result = await serviceOf(learner).start({ ...maria, entry: `https://youtu.be/${VIDEO}`, name: 'Hören 3', parts: ['hoeren-1'], ...wrong }, morning)
      expect(result).toMatchObject({ errors: { [field]: true }, kind: 'invalid' })
      expect(await count('exam-attempts', learner)).toBe(0)
      expect(await count('exam-outside-tests', learner)).toBe(0)
    })

    test('does not take another learner’s test', async () => {
      const view = await serviceOf(learner).view(await begin(learner, ['hoeren-1']))
      expect(await serviceOf(other).start({ ...maria, parts: ['hoeren-1'], test: view!.test.id }, morning)).toEqual({ kind: 'gone' })
      expect(await count('exam-attempts', other)).toBe(0)
    })

    test('is not to be seen by another learner', async () => {
      const id = await begin(learner, ['hoeren-1'])
      expect(await serviceOf(other).view(id)).toBeNull()
      for (const nonsense of [0, -1, 1.5, '1', null]) expect(await serviceOf(learner).view(nonsense)).toBeNull()
    })
  })

  describe('while it is answered', () => {
    test('keeps each cross, filled box and flag, and of two the one given last', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, ['hoeren-1'])
      expect(await service.save(id, { 1: mark('a', 1000), 2: mark('b', 1000, ['a'], true) }, morning)).toMatchObject({
        answeredAt: { 1: 1000, 2: 1000 },
        answers: { 1: { answer: 'a', filled: [], unsure: false }, 2: { answer: 'b', filled: ['a'], unsure: true } },
        kind: 'open',
        msLeft: null,
        now: morning.getTime(),
      })
      // An older one that arrives late does not replace a newer one; a newer one does, also an undo.
      await service.save(id, { 1: mark('c', 500), 2: mark(null, 2000, ['a', 'b'], false) }, morning)
      expect((await serviceOf(learner).view(id))!.marks).toEqual({
        answeredAt: { 1: 1000, 2: 2000 },
        answers: { 1: { answer: 'a', filled: [], unsure: false }, 2: { answer: null, filled: ['a', 'b'], unsure: false } },
      })
      await service.save(id, { 2: mark('b', 3000, ['a'], true) }, morning)
      expect((await serviceOf(learner).view(id))!.marks.answers[2]).toEqual({ answer: 'b', filled: ['a'], unsure: true })
    })

    test('takes only marks of the sheet’s questions that the pen makes', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, ['hoeren-1'])
      const saved = await service.save(id, { 1: mark('d'), 2: mark('a', morning, ['a']), 3: { answer: 'a', at: 5 }, 5: mark('a'), 4: mark('c') }, morning)
      expect(saved).toMatchObject({ answers: { 4: { answer: 'c' } } })
      expect(Object.keys((saved as { answers: object }).answers)).toEqual(['4'])
      for (const nonsense of [null, 'a', [mark('a')], 7]) expect(await service.save(id, nonsense, morning)).toMatchObject({ kind: 'open' })
    })

    test('is signed once, and keeps the look that was chosen for the next sheet too', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, ['hoeren-1'])
      expect(await service.sign(id, at('01T10:01:00'))).toBe(true)
      expect(await service.sign(id, at('01T10:09:00'))).toBe(true)
      expect((await service.view(id))!.signedAt).toBe('2026-06-01T10:01:00.000Z')
      expect(await service.setLook(id, 'grey')).toBe(true)
      expect(await service.setLook(id, 'pink')).toBe(false)
      expect((await service.view(id))!.look).toBe('grey')
      expect((await service.view(await begin(learner, ['lesen-1'])))!.look).toBe('grey')
    })

    test('takes nothing of another learner', async () => {
      const id = await begin(learner, ['hoeren-1'])
      const theirs = serviceOf(other)
      expect(await theirs.save(id, crosses({ 1: 'a' }), morning)).toEqual({ kind: 'gone' })
      expect(await theirs.sign(id, morning)).toBe(false)
      expect(await theirs.setLook(id, 'grey')).toBe(false)
      expect(await theirs.handIn(id, crosses({ 1: 'a' }), morning)).toBeNull()
      expect((await serviceOf(learner).view(id))).toMatchObject({ look: 'teal', marks: { answers: {} }, signedAt: null, state: 'answering' })
    })
  })

  describe('handing in', () => {
    test('keeps the last marks, and after it no answer can be changed', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, ['hoeren-1'])
      await service.save(id, crosses({ 1: 'a' }), morning)
      expect(await service.handIn(id, crosses({ 2: 'b' }), at('01T10:20:00'))).toBe('checking')
      expect(await service.save(id, crosses({ 1: 'c' }, at('01T10:21:00')), at('01T10:21:00'))).toEqual({ kind: 'finished' })
      expect(await service.handIn(id, crosses({ 3: 'c' }, at('01T10:21:00')), at('01T10:21:00'))).toBe('checking')
      expect(await serviceOf(learner).view(id)).toMatchObject({
        key: {},
        marks: { answers: { 1: { answer: 'a' }, 2: { answer: 'b' } } },
        said: { answeredAt: {}, answers: {} },
        state: 'checking',
      })
      expect((await serviceOf(learner).view(id))!.marks.answers[3]).toBeUndefined()
    })
  })

  describe('the check', () => {
    test('is kept while it goes on, can be taken back, and takes only statements about the sheet', async () => {
      const service = serviceOf(learner)
      const id = await begin(learner, ['hoeren-1'])
      await service.handIn(id, crosses({ 1: 'a', 2: 'b' }), morning)
      expect(await service.say(id, says({ 1: wrong('c'), 2: wrong(), 5: wrong('a'), 3: { right: 'd', wrong: true } }), morning)).toMatchObject({ kind: 'open' })
      await service.say(id, says({ 2: null }, at('01T10:05:00')), at('01T10:05:00'))
      expect(await serviceOf(learner).view(id)).toMatchObject({ said: { answers: { 1: wrong('c'), 2: null } }, state: 'checking' })
      expect(Object.keys((await serviceOf(learner).view(id) as { said: { answers: object } }).said.answers).sort()).toEqual(['1', '2'])
    })

    test('is not open before the hand-in or for another learner', async () => {
      const id = await begin(learner, ['hoeren-1'])
      expect(await serviceOf(learner).say(id, says({ 1: wrong() }), morning)).toEqual({ kind: 'finished' })
      expect(await serviceOf(learner).finish(id, {}, [], morning)).toBeNull()
      expect(await serviceOf(learner).correct(id, { 1: right })).toBe(false)
      await serviceOf(learner).handIn(id, {}, morning)
      expect(await serviceOf(other).say(id, says({ 1: wrong() }), morning)).toEqual({ kind: 'gone' })
      expect(await serviceOf(other).finish(id, {}, [], morning)).toBeNull()
      await finish(learner, id)
      expect(await serviceOf(other).correct(id, { 1: right })).toBe(false)
    })

    test('ends with the points of each Teil, and the key learned is kept with the test', async () => {
      const id = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b', 3: 'c' }, { 2: wrong('a') }, {}, at('01T10:30:00'))
      expect(await viewOf(learner, id)).toMatchObject({
        attemptNumber: 1,
        key: { 1: { right: 'a' }, 2: { right: 'a' }, 3: { right: 'c' } },
        results: { 1: true, 2: false, 3: true, 4: false },
        score: { level: null, right: 2, teile: [{ right: 2, teil: 1, total: 4 }], total: 4 },
      })
      expect(await stored(id)).toMatchObject({ finishedAt: '2026-06-01T10:30:00.000Z', hoerenLesen: null, results: { 1: true } })
    })

    test('has the level when all 45 were done, and keeps the points', async () => {
      const parts = ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5']
      const abc = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22, 23, 24, 25, 40, 41, 42, 43, 44, 45].map((number) => [number, 'a']))
      const rf = Object.fromEntries([10, 12, 14, 16, 31, 33, 35, 37, 38, 39].map((number) => [number, 'falsch']))
      const id = await done(learner, parts, { ...abc, ...rf, 11: 'b', 26: 'x' })
      expect((await viewOf(learner, id)).score).toMatchObject({ level: 'A2', right: 32, total: 45 })
      expect(await stored(id)).toMatchObject({ hoerenLesen: 32 })
    })
  })

  describe('a repeat', () => {
    test('shows nothing of the key before the hand-in, then scores itself and asks only what the key does not know', async () => {
      await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b', 3: 'c', 4: 'c' }, { 2: wrong(), 3: wrong('b') })
      const id = await begin(learner, ['hoeren-1'])
      const open = await serviceOf(learner).view(id)
      expect(open).toMatchObject({ hasKey: true, state: 'answering' })
      expect(open).not.toHaveProperty('key')
      expect(open).not.toHaveProperty('results')
      expect(JSON.stringify(open)).not.toMatch(/right|wrong/i)
      // Nor does the start page.
      expect(JSON.stringify(await serviceOf(learner).startPage())).not.toContain('answerKey')

      expect(await serviceOf(learner).handIn(id, crosses({ 1: 'b', 2: 'b', 3: 'b' }), morning)).toBe('checking')
      expect(await serviceOf(learner).view(id)).toMatchObject({ key: { 1: { right: 'a' }, 2: { wrong: ['b'] }, 3: { right: 'b' }, 4: { right: 'c' } }, state: 'checking' })
      await finish(learner, id)
      expect(await viewOf(learner, id)).toMatchObject({ attemptNumber: 2, results: { 1: false, 2: false, 3: true, 4: false } })
    })

    test('is scored at once when the key knows every right letter', async () => {
      await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b', 3: 'c', 4: 'a' })
      const id = await begin(learner, ['hoeren-1'])
      expect(await serviceOf(learner).handIn(id, crosses({ 1: 'a', 2: 'b' }), at('02T10:00:00'))).toBe('finished')
      expect(await viewOf(learner, id)).toMatchObject({ results: { 1: true, 2: true, 3: false, 4: false }, score: { right: 2 } })
    })

    test('counts as a first try where the parts were not done before: Hören today, Lesen tomorrow', async () => {
      const hoeren = await done(learner, ['hoeren-1', 'hoeren-2'], { 1: 'a' })
      const lesen = await done(learner, ['lesen-1'], { 21: 'a' })
      const again = await done(learner, ['hoeren-2', 'lesen-1'], { 21: 'a' })
      const third = await done(learner, ['lesen-1'], { 21: 'a' })
      expect(await Promise.all([hoeren, lesen, again, third].map(async (id) => (await viewOf(learner, id)).attemptNumber))).toEqual([1, 1, 2, 3])
    })
  })

  describe('a corrected check', () => {
    test('rewrites the key and the results of every finished sheet of the test', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b' })
      const second = await done(learner, ['hoeren-1'], { 1: 'b', 2: 'b' })
      expect((await viewOf(learner, second)).results).toMatchObject({ 1: false, 2: true })

      expect(await serviceOf(learner).correct(second, { 1: right, 2: wrong('c') })).toBe(true)
      expect(await viewOf(learner, second)).toMatchObject({ key: { 1: { right: 'b' }, 2: { right: 'c' } }, results: { 1: true, 2: false }, score: { right: 1 } })
      expect((await viewOf(learner, first)).results).toMatchObject({ 1: false, 2: false })
      expect(await stored(first)).toMatchObject({ results: { 1: false, 2: false } })
      // The number of each attempt stays.
      expect((await viewOf(learner, second)).attemptNumber).toBe(2)
    })

    /** Whether question 1 counts on these sheets, as their pages say and as is stored. */
    const counts = async (...ids: number[]) => {
      const seen: unknown[] = []
      for (const id of ids) {
        const { results } = await viewOf(learner, id)
        expect(await stored(id)).toMatchObject({ results: { 1: results[1] } })
        seen.push(results[1])
      }
      return seen
    }
    const correct = async (id: number, statement: ReturnType<typeof wrong>) => expect(await serviceOf(learner).correct(id, { 1: statement })).toBe(true)

    test('gives no sheet a point for an answer that the key alone had called wrong', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const second = await done(learner, ['hoeren-1'], { 1: 'b' })
      await correct(first, wrong())
      expect(await counts(first, second)).toEqual([false, false])
    })

    test('gives no sheet a point for a letter that had been marked wrong, once the key forgets the mark', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' }, { 1: wrong() })
      const second = await done(learner, ['hoeren-1'], { 1: 'a' })
      const third = await done(learner, ['hoeren-1'], { 1: 'b' })
      await correct(third, wrong())
      expect(await counts(first, second)).toEqual([false, false])
    })

    test.each([['a wrong answer', { 1: 'a' }], ['an empty answer', {}]])('takes the point of the key with it, when a right letter given for %s is taken back', async (_, answers) => {
      const first = await done(learner, ['hoeren-1'], answers as Record<number, string>, { 1: wrong('c') })
      const second = await done(learner, ['hoeren-1'], { 1: 'c' })
      expect(await counts(second)).toEqual([true])
      await correct(first, wrong())
      expect(await counts(first, second)).toEqual([false, false])
    })

    test('does not give back a confirmation that was withdrawn by marking the letter wrong', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const second = await done(learner, ['hoeren-1'], { 1: 'a' })
      await correct(second, wrong())
      expect(await counts(first)).toEqual([false])
      const third = await done(learner, ['hoeren-1'], { 1: 'b' })
      await correct(third, wrong())
      expect(await counts(first, second, third)).toEqual([false, false, false])
    })

    test('keeps a right letter that the key learned after the correcting page was loaded', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const second = await done(learner, ['hoeren-1'], { 1: 'b' })
      await correct(second, right)
      const third = await done(learner, ['hoeren-1'], { 1: 'b' })
      // The first sheet's page still shows it right, with no right letter.
      expect(await serviceOf(learner).correct(first, { 1: { ...wrong(), showed: null } })).toBe(true)
      expect(await counts(first, second, third)).toEqual([false, true, true])
    })

    test('leaves a sheet of the same test that is still open as it is', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const open = await begin(learner, ['hoeren-1'])
      await serviceOf(learner).correct(first, { 1: wrong('b') })
      expect(await serviceOf(learner).view(open)).toMatchObject({ state: 'answering' })
    })
  })

  describe('a check left open while the key moves on', () => {
    /** Sheet A names b as right and stays open; sheet B has b, and then says that b was wrong. */
    async function leftOpen() {
      const open = await begin(learner, ['hoeren-1'])
      await serviceOf(learner).handIn(open, crosses({ 1: 'a' }), morning)
      await serviceOf(learner).say(open, says({ 1: wrong('b') }), morning)
      const other = await done(learner, ['hoeren-1', 'hoeren-2'], { 1: 'b' })
      await serviceOf(learner).correct(other, { 1: wrong() })
      return { open, other }
    }
    const checkOf = async (id: number) => {
      const view = await serviceOf(learner).view(id)
      if (view?.state !== 'checking') throw new Error(`not in its check: ${view?.state}`)
      return view
    }

    test('does not take back that later word with the letter it named before', async () => {
      const { open, other } = await leftOpen()
      expect((await checkOf(open)).said.answers[1]).toEqual(wrong())
      await finish(learner, open)
      expect((await viewOf(learner, open)).key[1]).toEqual({ wrong: ['a', 'b'] })
      expect((await viewOf(learner, other)).results[1]).toBe(false)
    })

    test('does not bring the letter back once the key has forgotten the mark', async () => {
      const { open, other } = await leftOpen()
      const third = await done(learner, ['hoeren-1', 'hoeren-3'], { 1: 'c' })
      await serviceOf(learner).correct(third, { 1: wrong() })
      await finish(learner, open)
      expect((await viewOf(learner, open)).key[1]).not.toEqual({ right: 'b' })
      expect((await viewOf(learner, other)).results[1]).toBe(false)
    })

    test('takes no such letter from a request that arrives late, and tells the page what it keeps', async () => {
      const { open } = await leftOpen()
      const late = await serviceOf(learner).say(open, says({ 1: wrong('b') }, at('01T11:00:00')), morning)
      expect(late).toMatchObject({ answeredAt: { 1: at('01T11:00:00').getTime() + 1 }, answers: { 1: wrong() }, kind: 'open' })
    })

    test('holds a statement against the key of a check that is settling just then', async () => {
      const id = await begin(learner, ['hoeren-1'])
      await serviceOf(learner).handIn(id, crosses({ 1: 'a' }), morning)
      const { drizzle } = payload.db as unknown as { drizzle: { transaction(work: (tx: { execute(query: unknown): Promise<unknown> }) => Promise<void>): Promise<void> } }
      let saying: Promise<unknown> | undefined
      await drizzle.transaction(async (tx) => {
        await tx.execute(sql`UPDATE "exam_outside_tests" SET "answer_key" = '{"1":{"wrong":["b"]}}'::jsonb WHERE "id" = (SELECT "outside_test_id" FROM "exam_attempts" WHERE "id" = ${id})`)
        saying = serviceOf(learner).say(id, says({ 1: wrong('b') }), morning)
        // Long enough for a statement that does not wait to be written.
        await new Promise((resolve) => setTimeout(resolve, 500))
      })
      expect(await saying).toMatchObject({ answers: { 1: wrong() } })
    })
  })

  describe('a check page that shows an older key', () => {
    const handedIn = async (answers: Record<number, string>, parts = ['hoeren-1', 'hoeren-2']) => {
      const id = await begin(learner, parts)
      await serviceOf(learner).handIn(id, crosses(answers), morning)
      return id
    }

    test('does not end the check when another question is open by now, and keeps what it said', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const second = await handedIn({ 1: 'b', 5: 'c' })
      // The page shows question 1 as wrong, locked: it asks about 5 only.
      const asked = await asks(learner, second)
      expect(asked).toEqual([5])
      await serviceOf(learner).correct(first, { 1: wrong() })
      expect(await serviceOf(learner).finish(second, says({ 5: wrong('a') }), asked, morning)).toBe('checking')
      expect(await serviceOf(learner).view(second)).toMatchObject({ said: { answers: { 5: wrong('a') } }, state: 'checking' })
      expect((await viewOf(learner, first)).key).toEqual({ 1: { wrong: ['a'] } })
      expect(await finish(learner, second)).toBe('finished')
    })

    test('counts what it asked and left right as said, where the key has settled it so since', async () => {
      const second = await handedIn({ 1: 'a' })
      const asked = await asks(learner, second)
      const first = await done(learner, ['hoeren-1'], { 1: 'b' }, { 1: wrong('a') })
      expect(await serviceOf(learner).finish(second, {}, asked, morning)).toBe('finished')
      await serviceOf(learner).correct(first, { 1: wrong() })
      expect((await viewOf(learner, second)).results[1]).toBe(true)
    })

    test('does not let what it asked stand against the key: left right, where another letter is right now', async () => {
      const second = await handedIn({ 1: 'a' })
      const asked = await asks(learner, second)
      await done(learner, ['hoeren-1'], { 1: 'b' })
      expect(await serviceOf(learner).finish(second, {}, asked, morning)).toBe('finished')
      expect(await viewOf(learner, second)).toMatchObject({ key: { 1: { right: 'b' } }, results: { 1: false } })
    })
  })

  describe('a test an admin prepared', () => {
    async function prepared(answerKey: Record<number, unknown>) {
      const test = await payload.create({ collection: 'exam-outside-tests', data: { address: `https://youtu.be/${VIDEO}`, answerKey, name: 'Prepared 1', parts: ['hoeren-1'] } as never, overrideAccess: true })
      return Number(test.id)
    }
    const keyOfTest = async (id: number) => (await payload.findByID({ collection: 'exam-outside-tests', depth: 0, id, overrideAccess: true })).answerKey

    test('gets its source from its address, and shows no key before the hand-in', async () => {
      const test = await prepared({ 1: { right: 'c' }, 2: { right: 'b' } })
      expect(await payload.findByID({ collection: 'exam-outside-tests', depth: 0, id: test, overrideAccess: true })).toMatchObject({ learner: null, sameAs: `youtube:${VIDEO}`, source: 'youtube', videoId: VIDEO })
      const id = await begin(learner, ['hoeren-1'], { entry: undefined, name: undefined, test })
      const view = await serviceOf(learner).view(id)
      expect(view).toMatchObject({ hasKey: true, state: 'answering', test: { name: 'Prepared 1', prepared: true } })
      expect(JSON.stringify(view)).not.toMatch(/right|wrong/i)
    })

    test('has a key that no check or correction of a learner changes', async () => {
      const key = { 1: { right: 'c' }, 2: { right: 'b' } }
      const test = await prepared(key)
      const id = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b', 3: 'a' }, { 3: wrong('b') }, { entry: undefined, name: undefined, test })
      expect((await viewOf(learner, id)).results).toEqual({ 1: false, 2: true, 3: false, 4: false })
      await serviceOf(learner).correct(id, { 1: right, 3: right })
      // What the key decides stays; what it does not know is what the learner says of their own sheet.
      expect((await viewOf(learner, id)).results).toEqual({ 1: false, 2: true, 3: true, 4: false })
      expect(await keyOfTest(test)).toEqual(key)
    })

    test('can be done by each learner on their own sheets', async () => {
      const test = await prepared({ 1: { right: 'c' } })
      const id = await begin(learner, ['hoeren-1'], { entry: undefined, name: undefined, test })
      const theirs = await begin(other, ['hoeren-1'], { entry: undefined, name: undefined, test })
      expect(theirs).not.toBe(id)
      expect(await serviceOf(other).view(id)).toBeNull()
    })
  })

  describe('the start page', () => {
    test('lists the open sheets, and the tests done before with their last points', async () => {
      const first = await done(learner, ['hoeren-1'], { 1: 'a' }, {}, {}, at('01T10:00:00'))
      await done(learner, ['hoeren-1'], { 1: 'b' }, { 1: wrong('a') }, {}, at('02T10:00:00'))
      const second = await done(learner, ['hoeren-1'], { 1: 'a', 2: 'b' }, {}, { name: 'other words' }, at('03T10:00:00'))
      const open = await begin(learner, ['lesen-1'], { entry: 'Musterbuch', name: 'Test 4' })
      const handedIn = await begin(learner, ['lesen-2'], { entry: 'Musterbuch', name: 'Test 5' })
      await serviceOf(learner).handIn(handedIn, {}, morning)

      const page = await serviceOf(learner).startPage()
      expect(page.open).toEqual([
        { handedIn: true, id: handedIn, parts: ['lesen-2'], test: expect.objectContaining({ address: 'Musterbuch', name: 'Test 5', source: 'book' }) },
        { handedIn: false, id: open, parts: ['lesen-1'], test: expect.objectContaining({ name: 'Test 4' }) },
      ])
      expect(page.tests).toEqual([
        { last: { day: '2026-06-03', parts: ['hoeren-1'], right: 2, sheet: second, total: 4 }, test: expect.objectContaining({ name: 'Hören 3', source: 'youtube' }) },
      ])
      expect(second).not.toBe(first)
      expect(JSON.stringify(page)).not.toMatch(/"(key|answerKey)"/)
      expect(await serviceOf(other).startPage()).toEqual({ details: nobody, open: [], prepared: expect.any(Array), tests: [] })
    })
  })

  describe('throwing an open sheet away', () => {
    test('takes with it a test that only this sheet began, and no other', async () => {
      const service = serviceOf(learner)
      const only = await begin(learner, ['hoeren-1'], { entry: 'Musterbuch', name: 'Test 1' })
      expect(await service.discard(only)).toBe(true)
      expect(await service.view(only)).toBeNull()
      expect(await count('exam-outside-tests', learner)).toBe(0)

      const first = await done(learner, ['hoeren-1'], { 1: 'a' })
      const again = await begin(learner, ['hoeren-1'])
      await service.handIn(again, {}, morning)
      expect(await service.discard(again)).toBe(true)
      expect(await count('exam-outside-tests', learner)).toBe(1)
      expect((await viewOf(learner, first)).key).toEqual({ 1: { right: 'a' } })
    })

    test('is not for a finished sheet, or for another learner’s', async () => {
      const finished = await done(learner, ['hoeren-1'], { 1: 'a' })
      expect(await serviceOf(learner).discard(finished)).toBe(false)
      const open = await begin(learner, ['lesen-1'])
      expect(await serviceOf(other).discard(open)).toBe(false)
      expect(await serviceOf(learner).view(open)).not.toBeNull()
    })
  })

  describe('beside the rest of the exam area', () => {
    test('an outside test with sheets can not be deleted by itself', async () => {
      const id = await begin(learner, ['hoeren-1'])
      const test = (await serviceOf(learner).view(id))!.test.id
      await expect(payload.delete({ collection: 'exam-outside-tests', id: test, overrideAccess: true })).rejects.toThrow()
      await serviceOf(learner).discard(id)
      const free = await payload.create({ collection: 'exam-outside-tests', data: { address: 'Musterbuch', name: 'Prepared 2' } as never, overrideAccess: true })
      await expect(payload.delete({ collection: 'exam-outside-tests', id: free.id, overrideAccess: true })).resolves.toBeTruthy()
    })

    test('a learner reads no outside test through the API, nor finds its key through their own attempts', async () => {
      const id = await done(learner, ['hoeren-1'], { 1: 'a' })
      const test = (await serviceOf(learner).view(id))!.test.id
      for (const route of ['exam-outside-tests', `exam-outside-tests/${test}`]) {
        expect((await api.call('GET', route, learner)).status).toBe(403)
      }
      const own = await api.call('GET', `exam-attempts/${id}?depth=2`, learner)
      expect(own.body.outsideTest).toBe(test)
      expect((await api.call('GET', `exam-attempts?where[outsideTest.answerKey][exists]=true`, learner)).status).not.toBe(200)
      for (const [method, route, data] of [['POST', 'exam-attempts', { day: morning.toISOString(), kind: 'sheet', outsideTest: test }], ['PATCH', `exam-attempts/${id}`, { results: {} }], ['POST', 'exam-outside-tests', { address: 'x', name: 'x' }]] as const) {
        expect((await api.call(method, route, learner, data)).status).toBe(403)
      }
    })

    test('readiness reads nothing from a sheet', async () => {
      const { PayloadReadinessEvidence } = await import('../readiness/evidence-repository')
      await done(learner, ['hoeren-1'], { 1: 'a' })
      await begin(learner, ['lesen-1'])
      expect(await new PayloadReadinessEvidence({ id: learner.id }, async () => payload).evidence()).toEqual([])
    })
  })
})
