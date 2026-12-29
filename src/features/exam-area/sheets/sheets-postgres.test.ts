// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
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

  /** Starts a sheet and returns its id. */
  async function begin(account: ApiAccount, parts: string[], more: Record<string, unknown> = {}, now = morning): Promise<number> {
    const started = await serviceOf(account).start({ ...maria, entry: `https://youtu.be/${VIDEO}`, name: 'Hören 3', parts, ...more }, now)
    if (started.kind !== 'begun' && started.kind !== 'open') throw new Error(JSON.stringify(started))
    return started.sheet
  }

  describe('starting one', () => {
    test('fills the head in from what was typed, with the day in Germany and a number of seven digits', async () => {
      // 23:30 UTC on the last of May is already June in Germany.
      const id = await begin(learner, ['hoeren-1', 'hoeren-2'], {}, new Date('2026-05-31T23:30:00Z'))
      expect(await serviceOf(learner).view(id, morning)).toMatchObject({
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
      expect((await serviceOf(learner).startPage(morning)).details).toEqual(maria)
      const second = await begin(learner, ['lesen-1'], { ...nobody, surname: 'Muster' })
      expect((await serviceOf(learner).view(second, morning))!.header).toMatchObject({ birthDate: '', centre: '', firstName: '', surname: 'Muster', town: '' })
      expect((await serviceOf(learner).view(first, morning))!.header).toMatchObject({ firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' })
      // The town stays suggested when the last sheet has none.
      expect((await serviceOf(learner).startPage(morning)).details).toEqual({ ...nobody, surname: 'Muster', town: 'Musterstadt' })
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
      const first = await serviceOf(learner).view(await begin(learner, ['hoeren-1']), morning)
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
      const view = await serviceOf(learner).view(await begin(learner, ['hoeren-1']), morning)
      expect(await serviceOf(other).start({ ...maria, parts: ['hoeren-1'], test: view!.test.id }, morning)).toEqual({ kind: 'gone' })
      expect(await count('exam-attempts', other)).toBe(0)
    })

    test('is not to be seen by another learner', async () => {
      const id = await begin(learner, ['hoeren-1'])
      expect(await serviceOf(other).view(id, morning)).toBeNull()
      for (const nonsense of [0, -1, 1.5, '1', null]) expect(await serviceOf(learner).view(nonsense, morning)).toBeNull()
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
      expect((await serviceOf(learner).view(id, morning))!.marks).toEqual({
        answeredAt: { 1: 1000, 2: 2000 },
        answers: { 1: { answer: 'a', filled: [], unsure: false }, 2: { answer: null, filled: ['a', 'b'], unsure: false } },
      })
      await service.save(id, { 2: mark('b', 3000, ['a'], true) }, morning)
      expect((await serviceOf(learner).view(id, morning))!.marks.answers[2]).toEqual({ answer: 'b', filled: ['a'], unsure: true })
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
      expect((await service.view(id, morning))!.signedAt).toBe('2026-06-01T10:01:00.000Z')
      expect(await service.setLook(id, 'grey')).toBe(true)
      expect(await service.setLook(id, 'pink')).toBe(false)
      expect((await service.view(id, morning))!.look).toBe('grey')
      expect((await service.view(await begin(learner, ['lesen-1']), morning))!.look).toBe('grey')
    })

    test('takes nothing of another learner', async () => {
      const id = await begin(learner, ['hoeren-1'])
      const theirs = serviceOf(other)
      expect(await theirs.save(id, crosses({ 1: 'a' }), morning)).toEqual({ kind: 'gone' })
      expect(await theirs.sign(id, morning)).toBe(false)
      expect(await theirs.setLook(id, 'grey')).toBe(false)
      expect(await theirs.handIn(id, crosses({ 1: 'a' }), morning)).toBeNull()
      expect((await serviceOf(learner).view(id, morning))).toMatchObject({ look: 'teal', marks: { answers: {} }, signedAt: null, state: 'answering' })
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
      expect(await serviceOf(learner).view(id, morning)).toMatchObject({
        key: {},
        marks: { answers: { 1: { answer: 'a' }, 2: { answer: 'b' } } },
        said: { answeredAt: {}, answers: {} },
        state: 'checking',
      })
      expect((await serviceOf(learner).view(id, morning))!.marks.answers[3]).toBeUndefined()
    })
  })
})
