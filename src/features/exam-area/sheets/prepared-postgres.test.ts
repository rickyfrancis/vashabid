// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import { asksOf } from './check'
import type { PreparedTests } from './prepared'
import type { SheetService } from './service'

/** Who is asking the actions, and the Payload of this test. */
const now = vi.hoisted(() => {
  // Read when the collections are loaded.
  Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' })
  return { payload: null as unknown, user: null as null | { id: number; role: string } }
})
vi.mock('@/lib/payload/getPayload', () => ({ getPayloadClient: async () => now.payload }))
// Nobody: an account without the exam, which `requireExam` answers with not found.
vi.mock('@/features/account-features/require-feature.server', async () => {
  const { notFound } = await import('next/navigation')
  return { requireExam: async () => (now.user ? { user: now.user } : notFound()) }
})

const maria = { birthDate: '1992-06-28', centre: 'Musterprüfstelle', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' }

/** Tests from outside that an admin prepares (#261), on a real Postgres. */
describe.skipIf(!process.env.DATABASE_URL)('prepared tests (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  let serviceOf: (account: ApiAccount) => SheetService
  let prepared: PreparedTests
  const at = (time: string) => new Date(`2026-06-${time}Z`)
  const morning = at('01T10:00:00')

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('prepared261'))
    api = restApi(payload)
    now.payload = payload
    const { sheetServiceFor } = await import('./service')
    const { preparedTests } = await import('./prepared')
    serviceOf = (account) => sheetServiceFor({ id: account.id }, async () => payload)
    prepared = preparedTests(async () => payload)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await api.account(`prepared-learner-${made}`, 'learner')
    other = await api.account(`prepared-other-${made}`, 'learner')
  })

  /** Invented video ids of 11 characters, another for each test. */
  const video = () => `prepared${String(made).padStart(3, '0')}`
  const link = () => `https://youtu.be/${video()}`

  async function prepare(input: Record<string, unknown> = {}): Promise<number> {
    const saved = await prepared.save(null, { entry: link(), key: {}, name: 'Prepared 1', parts: ['hoeren-1'], ...input })
    if (saved.kind !== 'saved') throw new Error(JSON.stringify(saved))
    return saved.id
  }

  /** The prepared test of this id, as the learner's start page offers it. */
  const offered = async (account: ApiAccount, id: number) => (await serviceOf(account).startPage()).prepared?.find((each) => each.test.id === id)

  test('is found on the start page by a learner, with its parts and without its key', async () => {
    const id = await prepare({ key: { 1: 'c', 2: 'a' } })
    const found = await offered(learner, id)
    expect(found).toEqual({ parts: ['hoeren-1'], test: { address: link(), id, name: 'Prepared 1', prepared: true, source: 'youtube', videoId: video() } })
    expect(JSON.stringify(await serviceOf(learner).startPage())).not.toMatch(/"(key|answerKey)"/)
  })

  /** A sheet of a prepared test, begun as the start page's one tap does it. */
  async function begin(account: ApiAccount, test: number, parts: string[] = ['hoeren-1'], now = morning): Promise<number> {
    const started = await serviceOf(account).start({ ...maria, parts, test }, now)
    if (started.kind !== 'begun' && started.kind !== 'open') throw new Error(JSON.stringify(started))
    return started.sheet
  }

  test('taken from the list it is offered to nobody and no new sheet of it begins, while its sheets stay', async () => {
    const id = await prepare({ key: { 1: 'c' } })
    const open = await begin(learner, id)
    expect(await prepared.setListed(id, false)).toBe(true)
    expect(await offered(learner, id)).toBeUndefined()
    expect(await serviceOf(other).start({ ...maria, parts: ['hoeren-1'], test: id }, morning)).toEqual({ kind: 'gone' })
    expect(await serviceOf(learner).view(open)).toMatchObject({ state: 'answering', test: { name: 'Prepared 1', unlisted: true } })
    expect(await prepared.find(id)).toMatchObject({ key: { 1: { right: 'c' } }, parts: ['hoeren-1'], unlisted: true })
    // Changed while off the list, it stays off.
    await prepared.save(id, { entry: link(), key: { 1: 'a' }, name: 'Prepared 1b', parts: ['hoeren-1'] })
    expect(await offered(learner, id)).toBeUndefined()
    await prepared.setListed(id, true)
    expect(await offered(learner, id)).toMatchObject({ test: { name: 'Prepared 1b' } })
  })

  /** A crossed box as a page sends it. */
  const mark = (answer: string) => ({ answer: { answer, filled: [], unsure: false }, at: morning.getTime() })
  const crosses = (answers: Record<number, string>) => Object.fromEntries(Object.entries(answers).map(([number, answer]) => [number, mark(answer)]))
  const says = (statements: Record<number, { right: null | string; wrong: boolean }>) =>
    Object.fromEntries(Object.entries(statements).map(([number, answer]) => [number, { answer, at: morning.getTime() }]))

  /** Ends a check from a page that is opened now. */
  async function finish(account: ApiAccount, id: number, statements: ReturnType<typeof says> = {}) {
    const view = await serviceOf(account).view(id)
    if (view?.state !== 'checking') throw new Error(`not checking: ${view?.state}`)
    const asked = asksOf(view.parts, Object.fromEntries(Object.entries(view.marks.answers).map(([number, { answer }]) => [number, answer])), view.key)
    return serviceOf(account).finish(id, statements, asked, morning)
  }

  /** A sheet with these crosses, handed in and, where there is something to check, checked. */
  async function done(account: ApiAccount, test: number, parts: string[], answers: Record<number, string>, said: Record<number, { right: null | string; wrong: boolean }> = {}) {
    const id = await begin(account, test, parts)
    if ((await serviceOf(account).handIn(id, crosses(answers), morning)) === 'checking') await finish(account, id, says(said))
    return id
  }

  async function viewOf(account: ApiAccount, id: number) {
    const view = await serviceOf(account).view(id)
    if (view?.state !== 'finished') throw new Error(`not finished: ${view?.state}`)
    return view
  }

  test.each([
    ['on the page of the exam area', (id: number) => prepared.save(id, { entry: link(), key: { 1: 'a', 2: 'b' }, name: 'Prepared 1', parts: ['hoeren-1', 'hoeren-2'] })],
    ['in the admin area', (id: number) => payload.update({ collection: 'exam-outside-tests', data: { answerKey: { 1: { right: 'a' }, 2: { right: 'b' } } } as never, id, overrideAccess: true })],
  ])('a key changed %s scores the finished sheets of every learner again, and notes it on those that changed', async (_, change) => {
    const id = await prepare({ key: { 1: 'b', 2: 'b' }, parts: ['hoeren-1', 'hoeren-2'] })
    const gains = await done(learner, id, ['hoeren-1'], { 1: 'a', 2: 'b', 3: 'a' })
    const loses = await done(other, id, ['hoeren-1'], { 1: 'b', 2: 'b' })
    // Wrong before and after, but the right box it shows is another.
    const shows = await done(learner, id, ['hoeren-1'], { 1: 'c', 2: 'b' })
    const untouched = await done(other, id, ['hoeren-2'], { 5: 'a' })

    await change(id)

    expect(await viewOf(learner, gains)).toMatchObject({ keyCorrectedAt: expect.any(String), results: { 1: true, 2: true, 3: true, 4: false }, score: { right: 3 } })
    expect(await viewOf(other, loses)).toMatchObject({ keyCorrectedAt: expect.any(String), results: { 1: false, 2: true }, score: { right: 1 } })
    expect(await viewOf(learner, shows)).toMatchObject({ key: { 1: { right: 'a' } }, keyCorrectedAt: expect.any(String), score: { right: 1 } })
    expect(await viewOf(other, untouched)).not.toHaveProperty('keyCorrectedAt')
  })

  test('a changed key takes from an open check what it contradicts, and what a learner said of a question without an entry stays theirs', async () => {
    const id = await prepare({ key: { 1: 'b' } })
    const open = await begin(learner, id)
    await serviceOf(learner).handIn(open, crosses({ 1: 'a', 2: 'a', 3: 'a' }), morning)
    await serviceOf(learner).say(open, says({ 2: { right: 'b', wrong: true }, 3: { right: 'c', wrong: true } }), morning)

    await prepared.save(id, { entry: link(), key: { 1: 'b', 2: 'c' }, name: 'Prepared 1', parts: ['hoeren-1'] })
    expect(await serviceOf(learner).view(open)).toMatchObject({ said: { answers: { 2: { right: null, wrong: true }, 3: { right: 'c', wrong: true } } }, state: 'checking' })
    await finish(learner, open)

    expect((await viewOf(learner, open)).results).toEqual({ 1: false, 2: false, 3: false, 4: false })
    expect((await prepared.find(id))!.key).toEqual({ 1: { right: 'b' }, 2: { right: 'c' } })
  })

  /** The key as `prepare` made the test, with another. */
  const rekey = (id: number, key: Record<number, string>) => prepared.save(id, { entry: link(), key, name: 'Prepared 1', parts: ['hoeren-1'] })

  const rekey2 = (id: number, parts: string[], key: Record<number, string>) => prepared.save(id, { entry: link(), key, name: 'Prepared 1', parts })

  test('a corrected key takes the reason from an answer that is right now, and changing it back does not bring it back', async () => {
    const id = await prepare({ key: { 1: 'b', 2: 'b' } })
    const sheet = await done(learner, id, ['hoeren-1'], { 1: 'a', 2: 'a' })
    await serviceOf(learner).setReason(sheet, 1, 'trap')
    await serviceOf(learner).setReason(sheet, 2, 'guessed')

    await rekey(id, { 1: 'a', 2: 'b' })
    expect(await viewOf(learner, sheet)).toMatchObject({ allReasons: [{ count: 1, reason: 'guessed' }], results: { 1: true, 2: false } })
    expect((await viewOf(learner, sheet)).reasons).toEqual({ 2: 'guessed' })

    await rekey(id, { 1: 'b', 2: 'b' })
    expect(await viewOf(learner, sheet)).toMatchObject({ results: { 1: false, 2: false } })
    expect((await viewOf(learner, sheet)).reasons).toEqual({ 2: 'guessed' })
  })

  test('an entry taken out of the key leaves on a finished sheet no right box, and counts nothing nobody confirmed, until its learner says so', async () => {
    const id = await prepare({ key: { 1: 'a', 2: 'a', 3: 'a', 4: 'a' } })
    const sheet = await done(learner, id, ['hoeren-1'], { 1: 'b', 2: 'a', 3: 'a', 4: 'a' })
    expect(await viewOf(learner, sheet)).toMatchObject({ key: { 1: { right: 'a' } }, results: { 1: false, 2: true }, score: { right: 3 } })

    await rekey(id, { 3: 'a', 4: 'a' })
    // The answer the key had called right was never the learner's own word (#256): it stops counting.
    expect(await viewOf(learner, sheet)).toMatchObject({ keyCorrectedAt: expect.any(String), results: { 1: false, 2: false, 3: true }, score: { right: 2 } })
    expect((await viewOf(learner, sheet)).key).not.toHaveProperty('1')

    expect(await serviceOf(learner).correct(sheet, { 2: { right: null, wrong: false } })).toBe(true)
    expect((await viewOf(learner, sheet)).results[2]).toBe(true)
  })

  test('an entry taken out of the key leaves no right box of richtig and falsch either, and a learner’s own word on one stays', async () => {
    const key = { 10: 'richtig' }
    const id = await prepare({ key, parts: ['hoeren-3'] })
    // 12 has no entry: it is this learner's to say.
    const crossedRight = await done(learner, id, ['hoeren-3'], { 10: 'richtig', 12: 'richtig' }, { 12: { right: null, wrong: true } })
    const crossedWrong = await done(other, id, ['hoeren-3'], { 10: 'falsch' })
    expect((await viewOf(other, crossedWrong)).key[10]).toEqual({ right: 'richtig' })

    await rekey2(id, ['hoeren-3'], {})
    for (const [account, sheet] of [[learner, crossedRight], [other, crossedWrong]] as const) {
      const view = await viewOf(account, sheet)
      expect(view.key).not.toHaveProperty('10')
      expect(view.results[10]).toBe(false)
      expect(view.said[10]).toEqual({ right: null, wrong: true })
    }
    expect((await viewOf(learner, crossedRight)).said[12]).toEqual({ right: 'falsch', wrong: true })
  })

  test('a key the admin area writes with one of richtig and falsch as wrong names the other as right', async () => {
    const id = await prepare({ parts: ['hoeren-3'] })
    await payload.update({ collection: 'exam-outside-tests', data: { answerKey: { 10: { wrong: ['richtig'] } } } as never, id, overrideAccess: true })
    const sheet = await done(learner, id, ['hoeren-3'], { 10: 'richtig' })
    const view = await viewOf(learner, sheet)
    expect(view.key[10]).toEqual({ right: 'falsch' })
    expect(view.results[10]).toBe(false)
  })

  /** Holds the row of a sheet, or of a test, on a connection of its own, until let go. */
  async function holding(row: number, table: 'exam_attempts' | 'exam_outside_tests' = 'exam_attempts'): Promise<() => Promise<void>> {
    const client = await (payload.db as unknown as { pool: { connect(): Promise<{ query(text: string, values?: unknown[]): Promise<unknown>; release(): void }> } }).pool.connect()
    await client.query('BEGIN')
    await client.query(`SELECT 1 FROM "${table}" WHERE "id" = $1 FOR UPDATE`, [row])
    return async () => {
      await client.query('COMMIT')
      client.release()
    }
  }

  /** Until this many connections wait for a lock. */
  async function waiting(count: number) {
    const database = (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: unknown[] }> } }).drizzle
    for (let tries = 0; tries < 200; tries++) {
      const { rows } = await database.execute(sql`SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`)
      if (rows.length >= count) return
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error(`fewer than ${count} connections wait for a lock`)
  }

  /**
   * Something of a learner's while the key changes. The change stops half-way, at the sheet that is held, and is let go
   * once the learner's action waits for it (or, were nothing locked, has gone past it).
   */
  async function duringKeyChange(held: number, change: () => Promise<unknown>, action: () => Promise<unknown>) {
    const release = await holding(held)
    const changing = change()
    await waiting(1)
    const acting = action()
    await Promise.race([waiting(2).catch(() => {}), acting])
    await release()
    await Promise.all([changing, acting])
  }

  test('a sheet handed in while the key changes is scored with the new key', async () => {
    const id = await prepare({ key: { 1: 'a', 2: 'a', 3: 'a', 4: 'a' } })
    const held = await done(other, id, ['hoeren-1'], { 1: 'a' })
    const sheet = await begin(learner, id)
    await duringKeyChange(held, () => rekey(id, { 1: 'b', 2: 'a', 3: 'a', 4: 'a' }), () => serviceOf(learner).handIn(sheet, crosses({ 1: 'a' }), morning))
    expect((await viewOf(learner, sheet)).results[1]).toBe(false)
  })

  test('a check ended while the key changes is scored with the new key', async () => {
    const id = await prepare({ key: { 1: 'a' } })
    // Begun first: the change stops there, before it has touched the sheet in check.
    const held = await done(other, id, ['hoeren-1'], { 1: 'a' })
    const sheet = await begin(learner, id)
    await serviceOf(learner).handIn(sheet, crosses({ 1: 'a', 2: 'a' }), morning)
    await duringKeyChange(held, () => rekey(id, { 1: 'b' }), () => finish(learner, sheet))
    expect((await viewOf(learner, sheet)).results[1]).toBe(false)
  })

  test('a correction made while the key changes is kept, and scored with the new key', async () => {
    const id = await prepare({ key: { 1: 'a' } })
    const sheet = await done(learner, id, ['hoeren-1'], { 1: 'a', 2: 'a' })
    // Begun last: the change stops there, holding every other sheet already.
    const held = await done(other, id, ['hoeren-1'], { 1: 'a' })
    await duringKeyChange(held, () => rekey(id, { 1: 'b' }), () => serviceOf(learner).correct(sheet, { 2: { right: 'c', wrong: true } }))
    expect((await viewOf(learner, sheet)).results).toMatchObject({ 1: false, 2: false })
  })

  test('a reason given while the key changes is kept', async () => {
    const id = await prepare({ key: { 1: 'b', 2: 'b' } })
    const held = await done(other, id, ['hoeren-1'], { 1: 'a' })
    const sheet = await done(learner, id, ['hoeren-1'], { 1: 'a', 2: 'a' })
    await duringKeyChange(held, () => rekey(id, { 1: 'a', 2: 'b' }), () => serviceOf(learner).setReason(sheet, 2, 'trap'))
    expect((await viewOf(learner, sheet)).reasons).toEqual({ 2: 'trap' })
  })

  describe('two saves of one test at once', () => {
    /** A save in the admin area: only what it names. */
    const inAdmin = (id: number, data: Record<string, unknown>) => payload.update({ collection: 'exam-outside-tests', data: data as never, id, overrideAccess: true })
    const saves = {
      'the page of the exam area': { key: (id: number) => rekey(id, { 1: 'a' }), unlist: (id: number) => prepared.setListed(id, false) },
      'the admin area': { key: (id: number) => inAdmin(id, { answerKey: { 1: { right: 'a' } } }), unlist: (id: number) => inAdmin(id, { parts: { parts: ['hoeren-1'], unlisted: true } }) },
    }

    test.each(Object.entries(saves))('a new key, and then "take from the list" while the sheets are scored, on %s: both stay', async (_, save) => {
      const id = await prepare({ key: { 1: 'b' } })
      const sheet = await done(learner, id, ['hoeren-1'], { 1: 'a' })
      await duringKeyChange(sheet, () => save.key(id), () => save.unlist(id))
      expect(await prepared.find(id)).toMatchObject({ key: { 1: { right: 'a' } }, unlisted: true })
      expect((await viewOf(learner, sheet)).results[1]).toBe(true)
    })

    test.each(Object.entries(saves))('"take from the list", and then a new key before that is saved, on %s: both stay', async (_, save) => {
      const id = await prepare({ key: { 1: 'b' } })
      const sheet = await done(learner, id, ['hoeren-1'], { 1: 'a' })
      // The first stops where it writes the test.
      const release = await holding(id, 'exam_outside_tests')
      const unlisting = save.unlist(id)
      await waiting(1)
      const keying = save.key(id)
      await waiting(2)
      await release()
      await Promise.all([unlisting, keying])
      expect(await prepared.find(id)).toMatchObject({ key: { 1: { right: 'a' } }, unlisted: true })
      expect((await viewOf(learner, sheet)).results[1]).toBe(true)
    })
  })

  test('a learner’s corrected check keeps what it taught their own test while an admin renames that test', async () => {
    const started = await serviceOf(learner).start({ ...maria, entry: `Musterbuch ${made}`, name: 'Own test', parts: ['hoeren-1'] }, morning)
    if (started.kind !== 'begun') throw new Error(started.kind)
    expect(await serviceOf(learner).handIn(started.sheet, crosses({ 1: 'a' }), morning)).toBe('checking')
    expect(await finish(learner, started.sheet, says({ 1: { right: 'b', wrong: true } }))).toBe('finished')
    const own = (await serviceOf(learner).view(started.sheet))!.test.id
    // The correction is first at the test, and the rename comes while it waits to write.
    const release = await holding(own, 'exam_outside_tests')
    const correcting = serviceOf(learner).correct(started.sheet, { 1: { right: 'c', wrong: true } })
    await waiting(1)
    const renaming = payload.update({ collection: 'exam-outside-tests', data: { name: 'Renamed' } as never, id: own, overrideAccess: true })
    await waiting(2)
    await release()
    await Promise.all([correcting, renaming])
    expect(await payload.findByID({ collection: 'exam-outside-tests', id: own, overrideAccess: true })).toMatchObject({ answerKey: { 1: { right: 'c' } }, name: 'Renamed' })
  })

  // Such an edit names no test whose row could be held, and Payload writes every field it has read, the key too.
  test('several tests can not be edited together', async () => {
    const id = await prepare()
    const admin = await api.account(`prepared-admin-${made}`, 'admin')
    const together = await api.call('PATCH', `exam-outside-tests?where[id][in]=${id}`, admin, { name: 'Renamed' })
    expect(together.status).toBe(403)
    expect(await prepared.find(id)).toMatchObject({ name: 'Prepared 1' })
    expect((await api.call('PATCH', `exam-outside-tests/${id}`, admin, { name: 'Renamed' })).status).toBe(200)
  })

  describe('through the actions of the page', () => {
    const input = () => ({ entry: link(), key: { 1: 'c' }, name: 'Prepared 1', parts: ['hoeren-1'] })

    test('an admin prepares a test, takes it from the list and changes it', async () => {
      const { listPreparedTest, savePreparedTest } = await import('./prepared-actions')
      now.user = { id: learner.id, role: 'admin' }
      const saved = await savePreparedTest(null, input())
      if (saved.kind !== 'saved') throw new Error(JSON.stringify(saved))
      expect(await savePreparedTest(saved.id, { ...input(), name: 'Prepared 2' })).toEqual(saved)
      expect(await savePreparedTest(null, input())).toEqual({ id: saved.id, kind: 'exists' })
      expect(await savePreparedTest(null, { ...input(), entry: '', name: '', parts: [] })).toEqual({ errors: { entry: true, name: true, parts: true }, kind: 'invalid' })
      expect(await listPreparedTest(saved.id, false)).toBe(true)
      expect(await prepared.find(saved.id)).toMatchObject({ name: 'Prepared 2', unlisted: true })
    })

    test('a learner, and an admin without the exam, are refused and nothing changes', async () => {
      const { listPreparedTest, savePreparedTest } = await import('./prepared-actions')
      const id = await prepare({ key: { 1: 'c' } })
      const before = await prepared.find(id)
      for (const user of [{ id: learner.id, role: 'learner' }, null]) {
        now.user = user
        await expect(savePreparedTest(null, { ...input(), name: 'Mine' })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
        await expect(savePreparedTest(id, { ...input(), key: { 1: 'a' } })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
        await expect(listPreparedTest(id, false)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
      }
      expect(await prepared.find(id)).toEqual(before)
    })

    test('a test of a learner is not one to change, and nothing of another test is told', async () => {
      const { listPreparedTest, savePreparedTest } = await import('./prepared-actions')
      const started = await serviceOf(learner).start({ ...maria, entry: 'Musterbuch', name: `Own ${made}`, parts: ['hoeren-1'] }, morning)
      if (started.kind !== 'begun') throw new Error(started.kind)
      const own = (await serviceOf(learner).view(started.sheet))!.test.id
      now.user = { id: learner.id, role: 'admin' }
      expect(await savePreparedTest(own, input())).toEqual({ kind: 'gone' })
      expect(await listPreparedTest(own, false)).toBe(false)
      expect((await serviceOf(learner).view(started.sheet))!.test).toMatchObject({ name: `Own ${made}`, prepared: false })
    })
  })
})
