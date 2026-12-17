// @vitest-environment node
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'
import type { DayBasis } from './plan'
import type { TodayService } from './today-service'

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
  let serviceOf: (account: ApiAccount) => TodayService
  const full: DayBasis = { cards: 60, grammar: { name: 'Artikel', slug: 'articles' }, readingBatch: 1, shadowing: true, speaking: null }
  const basis = vi.fn(async () => full)
  const monday = new Date('2026-06-01T10:00:00Z')
  const tuesday = new Date('2026-06-02T10:00:00Z')

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('today136'))
    api = restApi(payload)
    const { TodayService } = await import('./today-service')
    const { PayloadExamProfiles } = await import('./profile-repository')
    serviceOf = (account) => new TodayService(new PayloadExamProfiles({ id: account.id }, async () => payload), basis)
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    basis.mockClear().mockResolvedValue(full)
    made += 1
    learner = await api.account(`today-learner-${made}`, 'learner')
    other = await api.account(`today-other-${made}`, 'learner')
  })
  const ticked = async (account: ApiAccount, now: Date) => (await serviceOf(account).today(now)).entries.filter((entry) => entry.ticked).map(({ kind }) => kind)

  test('before anything is set there is a plan for the usual time, and no date', async () => {
    const today = await serviceOf(learner).today(monday)
    expect(today).toMatchObject({ day: '2026-06-01', daysLeft: null, minutes: 120, profile: { examDate: null, focus: true, minutesPerDay: null }, shortDay: false })
    expect(today.entries.map(({ kind }) => kind)).toEqual(['review', 'grammar', 'shadowing', 'reading'])
  })

  test('date, minutes and where to start can be set, changed and emptied', async () => {
    const service = serviceOf(learner)
    await service.saveProfile({ examDate: '2026-06-11', focus: false, minutesPerDay: 30 })
    expect(await service.today(monday)).toMatchObject({ daysLeft: 10, minutes: 30, profile: { examDate: '2026-06-11', focus: false, minutesPerDay: 30 } })

    await service.saveProfile({ examDate: '2026-06-01', focus: true, minutesPerDay: 60 })
    expect(await service.today(monday)).toMatchObject({ daysLeft: 0, minutes: 60 })
    expect(await service.today(tuesday)).toMatchObject({ daysLeft: -1 })

    await service.saveProfile({ examDate: null, focus: true, minutesPerDay: null })
    expect(await service.today(monday)).toMatchObject({ daysLeft: null, minutes: 120 })
    expect((await serviceOf(other).today(monday)).profile.examDate).toBeNull()
  })

  test('signing in leads here until that is switched off', async () => {
    const { findExamFocus } = await import('./focus.server')
    const getPayload = async () => payload
    expect(await findExamFocus(learner.id, getPayload)).toBe(true)
    await serviceOf(learner).saveProfile({ examDate: null, focus: false, minutesPerDay: null })
    expect(await findExamFocus(learner.id, getPayload)).toBe(false)
    expect(await findExamFocus(other.id, getPayload)).toBe(true)
  })

  test('the plan stays the same all day, whatever has been done meanwhile', async () => {
    const before = await serviceOf(learner).today(monday)
    basis.mockResolvedValue({ ...full, cards: 0, grammar: null })
    expect(await serviceOf(learner).today(new Date('2026-06-01T21:59:00Z'))).toEqual(before)
    // Midnight in Germany.
    expect((await serviceOf(learner).today(new Date('2026-06-01T22:00:00Z'))).entries.map(({ kind }) => kind)).toEqual(['shadowing', 'reading'])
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
    await service.saveProfile({ examDate: null, focus: true, minutesPerDay: 40 })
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
    basis.mockResolvedValue({ cards: 0, grammar: null, readingBatch: null, shadowing: false, speaking: null })
    expect((await serviceOf(learner).today(monday)).entries).toEqual([])
  })

  test('the API shows a profile to its learner only, and lets nobody but the server write it', async () => {
    await serviceOf(learner).today(monday)
    const [{ id }] = (await api.call('GET', 'exam-profiles', learner)).body.docs
    expect((await api.call('GET', 'exam-profiles', other)).body.docs).toEqual([])
    expect((await api.call('GET', `exam-profiles/${id}`, other)).status).toBe(404)
    expect((await api.call('GET', 'exam-profiles', null)).status).toBe(403)
    expect((await api.call('PATCH', `exam-profiles/${id}`, learner, { focus: false })).status).toBe(403)
    expect((await api.call('POST', 'exam-profiles', other, {})).status).toBe(403)
  })
})
