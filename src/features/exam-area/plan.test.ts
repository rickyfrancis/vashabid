import { describe, expect, test } from 'vitest'

import { leftOut, planDay, type DayBasis } from './plan'

const everything: DayBasis = {
  cards: 60,
  grammar: { name: 'Adjektivendungen', slug: 'adjective-endings' },
  readingBatch: 3,
  shadowing: true,
  speaking: { id: 9, part: 'sprechen-2' },
}
const nothing: DayBasis = { cards: 0, grammar: null, readingBatch: null, shadowing: false, speaking: null }
const day = '2026-06-01'
const sum = (entries: { minutes: number }[]) => entries.reduce((total, { minutes }) => total + minutes, 0)

describe('the plan for a day (#136)', () => {
  test('lists what there is to do, each with its minutes and its page', () => {
    expect(planDay({ basis: everything, day, minutes: 120, shortDay: false }).map(({ href, kind }) => [kind, href])).toEqual([
      ['review', '/review'],
      ['grammar', '/grammar/adjective-endings'],
      ['speaking', '/exam/practise/speaking/9'],
      ['shadowing', '/shadowing'],
      ['reading', '/batches/3/reading'],
    ])
  })

  test('leaves out what there is nothing of', () => {
    const kinds = (basis: Partial<DayBasis>) => planDay({ basis: { ...everything, ...basis }, day, minutes: 120, shortDay: false }).map(({ kind }) => kind)
    expect(kinds({ cards: 0 })).not.toContain('review')
    expect(kinds({ speaking: null })).toEqual(['review', 'grammar', 'shadowing', 'reading'])
    expect(planDay({ basis: nothing, day, minutes: 120, shortDay: false })).toEqual([])
  })

  test('a review takes as long as its cards: four a minute, at most 40 minutes', () => {
    const review = (cards: number) => planDay({ basis: { ...nothing, cards }, day, minutes: 120, shortDay: false })[0].minutes
    expect([1, 4, 5, 60, 160, 900].map(review)).toEqual([1, 1, 2, 15, 40, 40])
  })

  test('fits the time on every day, and is never empty when there is something to do', () => {
    for (let date = 1; date <= 28; date += 1) {
      for (const minutes of [10, 11, 15, 20, 25, 30, 45, 60, 90, 120, 600]) {
        for (const shortDay of [false, true]) {
          const plan = planDay({ basis: everything, day: `2026-02-${String(date).padStart(2, '0')}`, minutes, shortDay })
          expect(sum(plan)).toBeLessThanOrEqual(shortDay ? minutes / 2 : minutes)
          expect(plan.length).toBeGreaterThan(0)
          expect(plan.every((entry) => entry.minutes > 0)).toBe(true)
        }
      }
    }
  })

  test('a short day has half the time', () => {
    const basis = { ...everything, cards: 400 }
    expect(sum(planDay({ basis, day, minutes: 60, shortDay: false }))).toBe(60)
    expect(sum(planDay({ basis, day, minutes: 60, shortDay: true }))).toBe(30)
  })

  test('is the same all day', () => {
    const plan = () => planDay({ basis: everything, day, minutes: 45, shortDay: false })
    expect(plan()).toEqual(plan())
  })

  test('with little time the reviews stay, and the rest takes turns from day to day', () => {
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']
    const plans = days.map((date) => planDay({ basis: everything, day: date, minutes: 20, shortDay: false }).map(({ kind }) => kind))
    expect(plans.every((kinds) => kinds[0] === 'review')).toBe(true)
    expect(new Set(plans.flat())).toEqual(new Set(['review', 'grammar', 'speaking', 'shadowing', 'reading']))
  })

  test('with the shortest day each thing still gets its turn, with less than its usual minutes', () => {
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']
    const turns = days.map((date) => planDay({ basis: everything, day: date, minutes: 10, shortDay: false }))
    expect(turns.map((plan) => plan.map(({ kind, minutes }) => [kind, minutes]))).toEqual(
      expect.arrayContaining([
        [['review', 5], ['grammar', 5]],
        [['review', 5], ['speaking', 5]],
      ]),
    )
    // Without reviews a short day of 5 minutes belongs to whatever has its turn.
    for (const date of days) expect(planDay({ basis: { ...everything, cards: 0 }, day: date, minutes: 10, shortDay: true })).toMatchObject([{ minutes: 5 }])
  })

  test('the turn goes to the next thing when there is nothing of the one that has it', () => {
    const basis = { ...nothing, grammar: everything.grammar }
    for (const date of ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']) {
      expect(planDay({ basis, day: date, minutes: 10, shortDay: false })).toMatchObject([{ kind: 'grammar', minutes: 10 }])
    }
  })

  test('what is ticked keeps its place, whatever arrives later in the day', () => {
    const plan = (basis: DayBasis, ticked: string[]) => planDay({ basis, day, minutes: 15, shortDay: false, ticked }).map(({ kind }) => kind)
    for (const date of ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']) {
      const early = { ...everything, cards: 0 }
      for (const { kind } of planDay({ basis: early, day: date, minutes: 15, shortDay: false })) {
        expect(planDay({ basis: everything, day: date, minutes: 15, shortDay: false, ticked: [kind] }).map((entry) => entry.kind)).toContain(kind)
      }
    }
    expect(plan(everything, [])).toEqual(plan(everything, ['review']))
  })

  test('says what there was no time for, and how much it needs', () => {
    const plan = { basis: everything, day, minutes: 10, shortDay: false }
    const planned = planDay(plan).map(({ kind }) => kind)
    const left = leftOut(everything, planDay(plan))
    expect([...planned, ...left.map(({ kind }) => kind)].sort()).toEqual(['grammar', 'reading', 'review', 'shadowing', 'speaking'])
    expect(leftOut(everything, [])).toEqual([
      { kind: 'review', minutes: 5 }, { kind: 'grammar', minutes: 15 }, { kind: 'speaking', minutes: 10 }, { kind: 'shadowing', minutes: 5 }, { kind: 'reading', minutes: 5 },
    ])
    expect(leftOut(nothing, [])).toEqual([])
    expect(leftOut(everything, planDay({ ...plan, minutes: 120 }))).toEqual([])
  })
})
