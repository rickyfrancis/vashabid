import { describe, expect, test } from 'vitest'

import { planDay, type DayBasis } from './plan'

const everything: DayBasis = {
  cards: 60,
  grammar: { name: 'Adjektivendungen', slug: 'adjective-endings' },
  lesen: { id: 21, part: 'lesen-4' },
  readingBatch: 3,
  shadowing: true,
  speaking: { id: 9, part: 'sprechen-2' },
}
const nothing: DayBasis = { cards: 0, grammar: null, lesen: null, readingBatch: null, shadowing: false, speaking: null }
const day = '2026-06-01'
const sum = (entries: { minutes: number }[]) => entries.reduce((total, { minutes }) => total + minutes, 0)

describe('the plan for a day (#136)', () => {
  test('lists what there is to do, each with its minutes and its page', () => {
    expect(planDay({ basis: everything, day, minutes: 120, shortDay: false }).map(({ href, kind }) => [kind, href])).toEqual([
      ['review', '/review'],
      ['grammar', '/grammar/adjective-endings'],
      ['lesen', '/exam/practise/reading/21'],
      ['speaking', '/exam/practise/speaking/9'],
      ['shadowing', '/shadowing'],
      ['reading', '/batches/3/reading'],
    ])
  })

  test('leaves out what there is nothing of', () => {
    const kinds = (basis: Partial<DayBasis>) => planDay({ basis: { ...everything, ...basis }, day, minutes: 120, shortDay: false }).map(({ kind }) => kind)
    expect(kinds({ cards: 0 })).not.toContain('review')
    expect(kinds({ speaking: null })).toEqual(['review', 'grammar', 'lesen', 'shadowing', 'reading'])
    expect(kinds({ lesen: null })).not.toContain('lesen')
    expect(planDay({ basis: nothing, day, minutes: 120, shortDay: false })).toEqual([])
  })

  test('a day that began before there was reading practice keeps its plan', () => {
    const before = { ...everything }
    delete before.lesen
    expect(planDay({ basis: before, day, minutes: 120, shortDay: false }).map(({ kind }) => kind)).toEqual(['review', 'grammar', 'speaking', 'shadowing', 'reading'])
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
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05']
    const plans = days.map((date) => planDay({ basis: everything, day: date, minutes: 20, shortDay: false }).map(({ kind }) => kind))
    expect(plans.every((kinds) => kinds[0] === 'review')).toBe(true)
    expect(new Set(plans.flat())).toEqual(new Set(['review', 'grammar', 'lesen', 'speaking', 'shadowing', 'reading']))
  })
})
