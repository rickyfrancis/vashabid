// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { DayBasis } from './plan'
import type { DaySource, PlanTarget, TodayService } from './today-service'

// Read when the collections are loaded.
vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Today (#136) on a real Postgres: the profile, the day's plan and its ticks. */
describe.skipIf(!process.env.DATABASE_URL)('the exam page Today (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let learner: ApiAccount
  let other: ApiAccount
  let made = 0
  /** The service of an account, as if each look at Today came onto the screen: what it shows is then kept (#221). */
  let serviceOf: (account: ApiAccount) => TodayService
  /** The same, rendering only, as for a page fetched ahead. */
  let unseen: (account: ApiAccount) => TodayService
  const opened = (service: TodayService): TodayService =>
    new Proxy(service, {
      get: (target, name) =>
        name === 'today'
          ? async (now: Date) => {
              const { toKeep, ...view } = await target.today(now)
              if (toKeep) await target.keep(toKeep, now)
              return view
            }
          : (Reflect.get(target, name) as () => unknown).bind(target),
    })
  const articles = { name: 'Artikel', slug: 'articles' }
  const perfect = { name: 'Perfekt', slug: 'perfect' }
  /** What there is to do now; `gone` are the topics and tasks that are no longer there. */
  let takesLid = true
  let there: DayBasis & { finished?: PlanTarget[]; gone: (number | string)[]; lastMock?: null | string; nextCards: 'now' | Date | null }
  const source: DaySource = {
    cards: vi.fn(async () => there.cards),
    finished: vi.fn(async () => there.finished ?? []),
    gaps: vi.fn(async () => there.gaps ?? {}),
    lastMock: async () => there.lastMock ?? null,
    grammar: async (kept) => (kept && !there.gone.includes(kept.slug) ? kept : there.grammar),
    hoeren: vi.fn(async (kept) => (kept && !there.gone.includes(kept.id) ? kept : there.hoeren)),
    lesen: vi.fn(async (kept) => (kept && !there.gone.includes(kept.id) ? kept : there.lesen)),
    lid: async () => there.lid ?? null,
    get takesLid() {
      return takesLid
    },
    readingBatch: async (kept) => kept ?? there.readingBatch,
    shadowing: async () => there.shadowing,
    nextCards: vi.fn(async () => there.nextCards),
    speaking: async (_day, kept) => (kept && !there.gone.includes(kept.id) ? kept : there.speaking),
    writing: async (kept) => (kept && !there.gone.includes(kept.id) ? kept : there.writing),
  }
  const monday = new Date('2026-06-01T10:00:00Z')
  const tuesday = new Date('2026-06-02T10:00:00Z')

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('today136'))
    api = restApi(payload)
    const { TodayService } = await import('./today-service')
    const { PayloadExamProfiles } = await import('./profile-repository')
    unseen = (account) => new TodayService(new PayloadExamProfiles({ id: account.id }, async () => payload), source)
    serviceOf = (account) => opened(unseen(account))
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    takesLid = true
    there = { cards: 60, gone: [], grammar: articles, hoeren: null, lesen: null, nextCards: 'now', readingBatch: 1, shadowing: true, speaking: null, writing: null }
    made += 1
    learner = await api.account(`today-learner-${made}`, 'learner')
    other = await api.account(`today-other-${made}`, 'learner')
  })
  const ticked = async (account: ApiAccount, now: Date) => (await serviceOf(account).today(now)).entries.filter((entry) => entry.ticked).map(({ kind }) => kind)

  test('before anything is set there is a plan for the usual time, and no date', async () => {
    const today = await serviceOf(learner).today(monday)
    expect(today).toMatchObject({ day: '2026-06-01', daysLeft: null, minutes: 120, profile: { examDate: null, minutesPerDay: null }, shortDay: false })
    expect(today.entries.map(({ kind }) => kind)).toEqual(['review', 'grammar', 'shadowing', 'reading'])
  })

  test('date and minutes can be set, changed and emptied', async () => {
    const service = serviceOf(learner)
    await service.saveProfile({ examDate: '2026-06-11', minutesPerDay: 30 })
    expect(await service.today(monday)).toMatchObject({ daysLeft: 10, minutes: 30, profile: { examDate: '2026-06-11', minutesPerDay: 30 } })

    await service.saveProfile({ examDate: '2026-06-01', minutesPerDay: 60 })
    expect(await service.today(monday)).toMatchObject({ daysLeft: 0, minutes: 60 })
    expect(await service.today(tuesday)).toMatchObject({ daysLeft: -1 })

    await service.saveProfile({ examDate: null, minutesPerDay: null })
    expect(await service.today(monday)).toMatchObject({ daysLeft: null, minutes: 120 })
    expect((await serviceOf(other).today(monday)).profile.examDate).toBeNull()
  })

  test('the plan stays the same all day, whatever has been done meanwhile', async () => {
    const before = await serviceOf(learner).today(monday)
    there = { ...there, cards: 0, grammar: null }
    expect(await serviceOf(learner).today(new Date('2026-06-01T21:59:00Z'))).toEqual(before)
    // Midnight in Germany.
    expect((await serviceOf(learner).today(new Date('2026-06-01T22:00:00Z'))).entries.map(({ kind }) => kind)).toEqual(['shadowing', 'reading'])
  })

  const named = async (now = monday) => (await serviceOf(learner).today(now)).entries.map(({ href, kind, ticked: done }) => [kind, href, done])

  test('the plan weighs how far each area is from B1 when the day begins, and keeps that all day (#161)', async () => {
    there = { ...there, gaps: { hoeren: 0, lesen: 0.5 }, hoeren: { id: 31, part: 'hoeren-2' }, lesen: { id: 21, part: 'lesen-4' } }
    const minutes = async (now: Date) => Object.fromEntries((await serviceOf(learner).today(now)).entries.map(({ kind, minutes: long }) => [kind, long]))
    const before = await minutes(monday)
    expect(before.lesen).toBeGreaterThan(20)
    expect(before.hoeren).toBe(10)
    there.gaps = { hoeren: 0.5, lesen: 0 }
    expect(await minutes(new Date('2026-06-01T20:00:00Z'))).toEqual(before)
    const next = await minutes(tuesday)
    expect([next.lesen, next.hoeren > 20]).toEqual([10, true])
  })

  test('a mock exam is suggested on its rhythm, and can be skipped (#161)', async () => {
    const service = serviceOf(learner)
    expect((await service.today(monday)).mock).toBe(false)
    await service.saveProfile({ examDate: '2026-06-29', minutesPerDay: null })
    expect((await service.today(monday)).mock).toBe(true)
    there.lastMock = '2026-05-30'
    expect((await service.today(monday)).mock).toBe(false)
    there.lastMock = null
    await service.skipMock(monday)
    expect((await service.today(monday)).mock).toBe(false)
    expect((await service.today(new Date('2026-06-08T10:00:00Z'))).mock).toBe(true)
    expect((await serviceOf(other).today(monday)).mock).toBe(false)
    // A skip long ago no longer counts.
    await serviceOf(other).saveProfile({ examDate: '2026-06-29', minutesPerDay: null })
    await serviceOf(other).skipMock(new Date('2026-05-01T10:00:00Z'))
    expect((await serviceOf(other).today(monday)).mock).toBe(true)
  })

  test('the minutes of what is ticked off are kept for each day, for the weekly email (#161)', async () => {
    const service = serviceOf(learner)
    const { entries } = await service.today(monday)
    const [first, second] = entries
    await service.tick('2026-06-01', first.kind, true)
    await service.tick('2026-06-01', second.kind, true)
    await service.today(monday)
    const { PayloadExamProfiles } = await import('./profile-repository')
    const practised = () => new PayloadExamProfiles({ id: learner.id }, async () => payload).practised()
    expect(await practised()).toEqual({ '2026-06-01': first.minutes + second.minutes })
    await service.tick('2026-06-01', second.kind, false)
    await service.today(monday)
    expect(await practised()).toEqual({ '2026-06-01': first.minutes })
    await service.today(tuesday)
    expect(await practised()).toEqual({ '2026-06-01': first.minutes })
    // Only the last two weeks are kept.
    await service.today(new Date('2026-06-20T10:00:00Z'))
    await service.tick('2026-06-20', (await service.today(new Date('2026-06-20T10:00:00Z'))).entries[0].kind, true)
    const late = await service.today(new Date('2026-06-20T10:00:00Z'))
    expect(await practised()).toEqual({ '2026-06-20': late.entries[0].minutes })
  })

  test('new minutes per day are in the minutes kept for today at once, as Today would count them (#184)', async () => {
    const service = serviceOf(learner)
    const [first] = (await service.today(monday)).entries
    await service.tick('2026-06-01', first!.kind, true)
    const { PayloadExamProfiles } = await import('./profile-repository')
    const practised = () => new PayloadExamProfiles({ id: learner.id }, async () => payload).practised()
    await service.saveProfile({ examDate: null, minutesPerDay: 20 }, monday)
    const kept = await practised()
    const ticked = (await service.today(monday)).entries.find(({ kind }) => kind === first!.kind)!
    expect(ticked.minutes).toBeLessThan(first!.minutes)
    expect(kept).toEqual({ '2026-06-01': ticked.minutes })
    // A day that is over stays as it was kept.
    await service.saveProfile({ examDate: null, minutesPerDay: 120 }, tuesday)
    expect(await practised()).toEqual(kept)
  })

  test('the settings alone say what Today says about the weekly email, confirmed or not (#184)', async () => {
    const { TodayService } = await import('./today-service')
    const { PayloadExamProfiles } = await import('./profile-repository')
    for (const confirmed of [true, false]) {
      const service = opened(new TodayService(new PayloadExamProfiles({ id: learner.id }, async () => payload), source, { confirmed }))
      await service.setWeeklyEmail(true, monday)
      const { profile, weeklyEmail } = await service.today(monday)
      expect(weeklyEmail?.confirmed).toBe(confirmed)
      expect(await service.settings()).toEqual({ profile, weeklyEmail })
    }
  })

  test('the weekly email: off by default, switched on and off; not there without email (#161)', async () => {
    const { TodayService } = await import('./today-service')
    const { PayloadExamProfiles } = await import('./profile-repository')
    const withEmail = opened(new TodayService(new PayloadExamProfiles({ id: learner.id }, async () => payload), source, { confirmed: true }))
    expect((await withEmail.today(monday)).weeklyEmail).toEqual({ confirmed: true, on: false })
    await withEmail.setWeeklyEmail(true, monday)
    expect((await withEmail.today(monday)).weeklyEmail).toEqual({ confirmed: true, on: true })
    expect((await serviceOf(learner).today(monday)).weeklyEmail).toBeNull()
    await withEmail.setWeeklyEmail(false, monday)
    expect((await withEmail.today(monday)).weeklyEmail).toEqual({ confirmed: true, on: false })
  })

  test('without a confirmed address the weekly email cannot be switched on (#161)', async () => {
    const { TodayService } = await import('./today-service')
    const { PayloadExamProfiles } = await import('./profile-repository')
    const unconfirmed = opened(new TodayService(new PayloadExamProfiles({ id: learner.id }, async () => payload), source, { confirmed: false }))
    await unconfirmed.setWeeklyEmail(true, monday)
    expect((await unconfirmed.today(monday)).weeklyEmail).toEqual({ confirmed: false, on: false })
  })

  test('a tick just before midnight counts on its day, when the page next shows the new day (#161)', async () => {
    const service = serviceOf(learner)
    const lateMonday = new Date('2026-06-01T21:59:00Z')
    const { entries } = await service.today(lateMonday)
    await service.tick('2026-06-01', entries[0].kind, true)
    const { PayloadExamProfiles } = await import('./profile-repository')
    expect(await new PayloadExamProfiles({ id: learner.id }, async () => payload).practised()).toEqual({ '2026-06-01': entries[0].minutes })
    await service.today(new Date('2026-06-01T22:00:01Z'))
    expect(await new PayloadExamProfiles({ id: learner.id }, async () => payload).practised()).toEqual({ '2026-06-01': entries[0].minutes })
  })

  test('a letter keeps its place for the day, and comes to a day that began before there were any (#140)', async () => {
    await serviceOf(learner).today(monday)
    const { docs } = await payload.find({ collection: 'exam-profiles', where: { learner: { equals: learner.id } } })
    const { writing: _, ...before } = docs[0].plannedFrom as unknown as DayBasis
    await payload.update({ collection: 'exam-profiles', data: { plannedFrom: before as never }, id: docs[0].id })
    there.writing = { id: 4 }
    expect(await named()).toContainEqual(['writing', '/exams/dtz-b1/practise/writing/4', false])
    there.writing = { id: 5 }
    expect(await named()).toContainEqual(['writing', '/exams/dtz-b1/practise/writing/4', false])
    there.gone = [4]
    expect(await named()).toContainEqual(['writing', '/exams/dtz-b1/practise/writing/5', false])
  })

  test('"Leben in Deutschland" comes to a day that began before it, with at most 15 minutes (#152)', async () => {
    await serviceOf(learner).today(monday)
    const { docs } = await payload.find({ collection: 'exam-profiles', where: { learner: { equals: learner.id } } })
    const { lid: _, ...before } = docs[0].plannedFrom as unknown as DayBasis
    await payload.update({ collection: 'exam-profiles', data: { plannedFrom: before as never }, id: docs[0].id })
    there.lid = { first: false }
    const { entries } = await serviceOf(learner).today(monday)
    expect(entries.find(({ kind }) => kind === 'lid')).toMatchObject({ href: '/exams/lid', ticked: false })
    expect(entries.find(({ kind }) => kind === 'lid')!.minutes).toBeLessThanOrEqual(15)
    there.lid = null
  })

  test('an entry of "Leben in Deutschland" leaves a day that has begun once the account may not use it, ticked or not (#213)', async () => {
    there.lid = { first: false }
    await serviceOf(learner).today(monday)
    await serviceOf(learner).tick('2026-06-01', 'lid', true)
    takesLid = false
    expect((await serviceOf(learner).today(monday)).entries.map(({ kind }) => kind)).not.toContain('lid')
    there.lid = null
  })

  test('cards are counted to the end of the day here, and asked for again only while there are none', async () => {
    const cards = vi.mocked(source.cards).mockClear()
    there.cards = 0
    // Five minutes after midnight in Germany nothing is due yet.
    expect((await named(new Date('2026-05-31T22:05:00Z'))).map(([kind]) => kind)).not.toContain('review')
    expect(cards).toHaveBeenLastCalledWith('2026-06-01')
    there.cards = 8
    expect(await named()).toContainEqual(['review', '/review', false])
    cards.mockClear()
    await named()
    expect(cards).not.toHaveBeenCalled()
  })

  test('says whether there are cards to review now, or when the next ones come', async () => {
    const nextCards = vi.mocked(source.nextCards).mockClear()
    const next = async () => (await serviceOf(learner).today(monday)).nextCards
    expect(await next()).toBe('now')
    expect(nextCards).toHaveBeenLastCalledWith(monday, '2026-06-01')
    // With the minute it names begun, they are there.
    there.nextCards = new Date('2026-06-01T16:09:20Z')
    expect(await next()).toBe('2026-06-01T16:10:00.000Z')
    there.nextCards = null
    expect(await next()).toBeNull()

    nextCards.mockClear()
    there.cards = 0
    expect((await serviceOf(other).today(monday)).nextCards).toBeNull()
    expect(nextCards).not.toHaveBeenCalled()
  })

  test('what was shown stays for the day; what arrives waits for free time', async () => {
    const service = serviceOf(learner)
    await service.saveProfile({ examDate: null, minutesPerDay: 10 })
    there = { ...there, cards: 0 }
    const before = await named()
    there = { ...there, cards: 60, speaking: { id: 9, part: 'sprechen-2' } }
    expect(await named()).toEqual(before)
    expect((await service.today(monday)).leftOut.map(({ kind }) => kind)).toContain('review')

    await service.saveProfile({ examDate: null, minutesPerDay: 120 })
    expect((await named()).map(([kind]) => kind)).toEqual(['review', 'grammar', 'speaking', 'shadowing', 'reading'])
    await service.saveProfile({ examDate: null, minutesPerDay: 10 })
    expect(await named()).toEqual(before)
  })

  test('a ticked entry stays with any time, and a tick by mistake can be taken back and set again', async () => {
    const service = serviceOf(learner)
    await named()
    await service.tick('2026-06-01', 'reading', true)
    await service.saveProfile({ examDate: null, minutesPerDay: 10 })
    await service.setShortDay('2026-06-01', true)
    expect(await named()).toContainEqual(['reading', '/batches/1/reading', true])
    await service.tick('2026-06-01', 'reading', false)
    expect(await named()).toContainEqual(['reading', '/batches/1/reading', false])
    await service.tick('2026-06-01', 'reading', true)
    expect(await named()).toContainEqual(['reading', '/batches/1/reading', true])
    // The next day knows nothing of it.
    expect((await named(tuesday)).every(([, , done]) => !done)).toBe(true)
  })

  test('a plan item is ticked when its task is finished, not by opening it, and a tick taken back by hand stays taken back (#170)', async () => {
    there = { ...there, lesen: { id: 21, part: 'lesen-1' } }
    const service = serviceOf(learner)
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])

    // A task that is not in today's plan ticks nothing, and neither does another task of the same kind.
    await service.tickFinished({ href: '/exams/dtz-b1/practise/reading/99', kind: 'lesen' }, monday)
    await service.tickFinished({ href: '/exams/dtz-b1/practise/reading/21', kind: 'hoeren' }, monday)
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])

    await service.tickFinished({ href: '/exams/dtz-b1/practise/reading/21', kind: 'lesen' }, monday)
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', true])
    // The minutes practised follow, for the weekly email.
    expect(Object.values(await new (await import('./profile-repository')).PayloadExamProfiles({ id: learner.id }, async () => payload).practised()).every((minutes) => minutes > 0)).toBe(true)

    await service.tick('2026-06-01', 'lesen', false)
    await service.tickFinished({ href: '/exams/dtz-b1/practise/reading/21', kind: 'lesen' }, monday)
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])

    // Another day does not carry it over.
    await service.tickFinished({ href: '/exams/dtz-b1/practise/reading/21', kind: 'lesen' }, tuesday)
    expect((await named()).every(([, , done]) => done === false)).toBe(true)
  })

  test('two results saved at once keep the minutes of both (#170)', async () => {
    there = { ...there, hoeren: { id: 31, part: 'hoeren-2' }, lesen: { id: 21, part: 'lesen-1' } }
    const service = serviceOf(learner)
    const { entries } = await service.today(monday)
    const minutes = entries.filter(({ kind }) => kind === 'hoeren' || kind === 'lesen').reduce((sum, entry) => sum + entry.minutes, 0)

    // Both read the plan before either writes, as two requests at once may.
    const { PayloadExamProfiles } = await import('./profile-repository')
    const { tickFinishedTask } = await import('./today-service')
    let waiting = 0
    let go = () => {}
    const both = new Promise<void>((resolve) => (go = resolve))
    const meeting = () => {
      const profiles = new PayloadExamProfiles({ id: learner.id }, async () => payload)
      const find = profiles.find.bind(profiles)
      let first = true
      profiles.find = async () => {
        const found = await find()
        if (first) {
          first = false
          waiting += 1
          if (waiting === 2) go()
          await both
        }
        return found
      }
      return profiles
    }
    await Promise.all([
      tickFinishedTask(meeting(), { href: '/exams/dtz-b1/practise/reading/21', kind: 'lesen' }, monday),
      tickFinishedTask(meeting(), { href: '/exams/dtz-b1/practise/listening/31', kind: 'hoeren' }, monday),
    ])

    expect(await new PayloadExamProfiles({ id: learner.id }, async () => payload).practised()).toEqual({ '2026-06-01': minutes })
  })

  test('what was finished before the day had a plan is ticked when the plan begins, and only then (#170)', async () => {
    there = { ...there, finished: [{ href: '/exams/dtz-b1/practise/speaking/9', kind: 'speaking' }, { href: '/exams/dtz-b1/practise/reading/99', kind: 'lesen' }], lesen: { id: 21, part: 'lesen-1' }, speaking: { id: 9, part: 'sprechen-2' } }
    expect(await ticked(learner, monday)).toEqual(['speaking'])
    const { PayloadExamProfiles } = await import('./profile-repository')
    expect(Object.values(await new PayloadExamProfiles({ id: learner.id }, async () => payload).practised())[0]).toBeGreaterThan(0)

    // The plan exists now: what the source says later ticks nothing by itself, and a tick taken back stays back.
    await serviceOf(learner).tick('2026-06-01', 'speaking', false)
    expect(await ticked(learner, monday)).toEqual([])
  })

  test('a topic or task that is gone is replaced, and a task that arrives gets its entry', async () => {
    expect(await named()).toContainEqual(['grammar', '/grammar/articles', false])
    there = { ...there, gone: ['articles'], grammar: perfect, speaking: { id: 9, part: 'sprechen-2' } }
    expect(await named()).toEqual(expect.arrayContaining([['grammar', '/grammar/perfect', false], ['speaking', '/exams/dtz-b1/practise/speaking/9', false]]))
    there = { ...there, gone: ['articles', 'perfect', 9], grammar: null, speaking: null }
    expect((await named()).map(([kind]) => kind)).toEqual(['review', 'shadowing', 'reading'])
  })

  test('a reading task stays for the day, is replaced when it is gone, and stays when it was ticked (#139)', async () => {
    there = { ...there, lesen: { id: 21, part: 'lesen-1' } }
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])
    there = { ...there, lesen: { id: 22, part: 'lesen-2' } }
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])
    there = { ...there, gone: [21] }
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/22', false])
    await serviceOf(learner).tick('2026-06-01', 'lesen', true)
    there = { ...there, gone: [21, 22], lesen: null }
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/22', true])
  })

  test('a day that began before there was reading practice gets its task too, once', async () => {
    await named()
    await payload.db.updateOne({
      collection: 'exam-profiles',
      data: { plannedFrom: { cards: 60, grammar: articles, readingBatch: 1, shadowing: true, speaking: null } },
      where: { learner: { equals: learner.id } },
    })
    expect((await named()).map(([kind]) => kind)).toEqual(['review', 'grammar', 'shadowing', 'reading'])
    expect(source.lesen).toHaveBeenLastCalledWith(null)
    const changed = async () => (await api.call('GET', 'exam-profiles', learner)).body.docs[0].updatedAt
    const before = await changed()
    await named()
    expect(await changed()).toBe(before)
    there = { ...there, lesen: { id: 21, part: 'lesen-1' } }
    expect(await named()).toContainEqual(['lesen', '/exams/dtz-b1/practise/reading/21', false])
  })

  test('what was ticked stays as it was, also when it is gone', async () => {
    await named()
    await serviceOf(learner).tick('2026-06-01', 'grammar', true)
    there = { ...there, gone: ['articles'], grammar: perfect }
    expect(await named()).toContainEqual(['grammar', '/grammar/articles', true])
  })

  test('entries are ticked off and back for the day, and several at once', async () => {
    const service = serviceOf(learner)
    await service.today(monday)
    await Promise.all([service.tick('2026-06-01', 'review', true), service.tick('2026-06-01', 'grammar', true), service.tick('2026-06-01', 'grammar', true)])
    expect(await ticked(learner, monday)).toEqual(['review', 'grammar'])
    await service.tick('2026-06-01', 'review', false)
    expect(await ticked(learner, monday)).toEqual(['grammar'])
    await serviceOf(other).today(monday)
    expect(await ticked(other, monday)).toEqual([])
  })

  test('what is not an entry of a plan is not ticked', async () => {
    await serviceOf(learner).today(monday)
    await serviceOf(learner).tick('2026-06-01', 'everything', true)
    await serviceOf(learner).tick('yesterday', 'review', true)
    expect(await ticked(learner, monday)).toEqual([])
  })

  test('a short day halves the time, for that day only', async () => {
    const service = serviceOf(learner)
    await service.saveProfile({ examDate: null, minutesPerDay: 40 })
    await service.today(monday)
    await service.setShortDay('2026-06-01', true)
    expect(await service.today(monday)).toMatchObject({ minutes: 20, shortDay: true })
    await service.setShortDay('2026-06-01', false)
    expect(await service.today(monday)).toMatchObject({ minutes: 40, shortDay: false })
    await service.setShortDay('2026-06-01', true)
    expect(await service.today(tuesday)).toMatchObject({ minutes: 40, shortDay: false })
  })

  test('a new day begins with nothing ticked, and a missed one leaves nothing behind', async () => {
    const service = serviceOf(learner)
    await service.today(monday)
    await service.tick('2026-06-01', 'review', true)
    const friday = new Date('2026-06-05T10:00:00Z')
    const later = await service.today(friday)
    expect(later.entries.some((entry) => entry.ticked)).toBe(false)
    expect(later.entries.reduce((sum, { minutes }) => sum + minutes, 0)).toBeLessThanOrEqual(120)
    // A page left open since Monday ticks nothing of Friday.
    await service.tick('2026-06-01', 'review', true)
    expect(await ticked(learner, friday)).toEqual([])
  })

  test('two first looks at once make one plan', async () => {
    const [one, two] = await Promise.all([serviceOf(learner).today(monday), serviceOf(learner).today(monday)])
    expect(one).toEqual(two)
    expect((await api.call('GET', 'exam-profiles', learner)).body.docs).toHaveLength(1)
  })

  test('without anything to do the plan is empty', async () => {
    there = { cards: 0, gone: [], grammar: null, hoeren: null, lesen: null, nextCards: null, readingBatch: null, shadowing: false, speaking: null, writing: null }
    expect(await serviceOf(learner).today(monday)).toMatchObject({ entries: [], leftOut: [] })
  })

  test('the API shows a profile to its learner only, and lets nobody but the server write it', async () => {
    await serviceOf(learner).today(monday)
    const [{ id }] = (await api.call('GET', 'exam-profiles', learner)).body.docs
    expect((await api.call('GET', 'exam-profiles', other)).body.docs).toEqual([])
    expect((await api.call('GET', `exam-profiles/${id}`, other)).status).toBe(404)
    expect((await api.call('GET', 'exam-profiles', null)).status).toBe(403)
    expect((await api.call('PATCH', `exam-profiles/${id}`, learner, { minutesPerDay: 15 })).status).toBe(403)
    expect((await api.call('POST', 'exam-profiles', other, {})).status).toBe(403)
  })

  describe('a page that is fetched ahead stores nothing until it is on screen (#221)', () => {
    const profilesOf = async (account: ApiAccount) => {
      const { PayloadExamProfiles } = await import('./profile-repository')
      return new PayloadExamProfiles({ id: account.id }, async () => payload)
    }
    const planned = async () => (await (await profilesOf(learner)).find())?.planned ?? null

    test('looking stores nothing; what is kept is what was shown', async () => {
      there.finished = [{ href: '/shadowing', kind: 'shadowing' }]
      const { toKeep, ...shown } = await unseen(learner).today(monday)
      expect(await planned()).toBeNull()
      expect(shown.entries.filter(({ ticked: done }) => done).map(({ kind }) => kind)).toEqual(['shadowing'])

      // Reviewed and read on in between: the plan that is kept is still the one on the screen.
      there = { ...there, cards: 5, readingBatch: 2 }
      expect(await unseen(learner).keep(toKeep!, monday)).toBe(true)
      expect((await planned())!.basis).toEqual(shown.basis)
      expect((await planned())!.ticked).toEqual(['shadowing'])
      const after = await unseen(learner).today(monday)
      expect(after).toEqual({ ...shown, toKeep: null })
      expect((await (await profilesOf(learner)).practised())['2026-06-01']).toBe(shown.entries.find(({ kind }) => kind === 'shadowing')!.minutes)
    })

    test('a page fetched before midnight and opened after it begins the new day’s plan', async () => {
      const { toKeep } = await unseen(learner).today(new Date('2026-06-01T21:59:00Z'))
      // The screen still shows the day before.
      expect(await unseen(learner).keep(toKeep!, new Date('2026-06-01T22:01:00Z'))).toBe(false)
      expect((await planned())!.day).toBe('2026-06-02')
    })

    test('kept twice at once, there is one plan', async () => {
      const { toKeep, ...shown } = await unseen(learner).today(monday)
      expect(await Promise.all([unseen(learner).keep(toKeep!, monday), unseen(learner).keep(toKeep!, monday)])).toEqual([true, true])
      expect(await unseen(learner).today(monday)).toEqual({ ...shown, toKeep: null })
      expect((await payload.find({ collection: 'exam-profiles', overrideAccess: true, where: { learner: { equals: learner.id } } })).totalDocs).toBe(1)
    })

    test('a page fetched earlier does not replace what was kept since', async () => {
      const early = (await unseen(learner).today(monday)).toKeep!
      there = { ...there, grammar: perfect }
      const late = (await unseen(learner).today(monday)).toKeep!
      expect(await unseen(learner).keep(late, monday)).toBe(true)
      expect(await unseen(learner).keep(early, monday)).toBe(false)
      expect((await planned())!.basis.grammar).toEqual(perfect)

      // The same for a plan that had begun: its topic went, another came, and then an old page is shown.
      there = { ...there, grammar: articles, gone: ['perfect'] }
      const old = (await unseen(learner).today(monday)).toKeep!
      there = { ...there, grammar: { name: 'Dativ', slug: 'dative' } }
      await unseen(learner).keep((await unseen(learner).today(monday)).toKeep!, monday)
      await unseen(learner).keep(old, monday)
      expect((await planned())!.basis.grammar!.slug).toBe('dative')
    })

    test('a tick or a short day set before the plan is kept is not lost', async () => {
      const { entries } = await unseen(learner).today(monday)
      await unseen(learner).tick('2026-06-01', entries[0]!.kind, true, monday)
      expect((await planned())!.ticked).toEqual([entries[0]!.kind])
      await unseen(other).setShortDay('2026-06-01', true, monday)
      expect((await (await profilesOf(other)).find())!.planned).toMatchObject({ day: '2026-06-01', shortDay: true })
      // Of another day nothing begins.
      await unseen(other).tick('2026-05-31', 'grammar', true, monday)
      expect((await (await profilesOf(other)).find())!.planned!.day).toBe('2026-06-01')
    })
  })
})
