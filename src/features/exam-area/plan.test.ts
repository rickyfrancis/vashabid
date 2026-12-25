import { describe, expect, test } from 'vitest'

import { leftOut, planDay, shownKinds, type DayBasis, type PlanKind } from './plan'

const everything: DayBasis = {
  cards: 60,
  grammar: { name: 'Adjektivendungen', slug: 'adjective-endings' },
  hoeren: { id: 31, part: 'hoeren-2' },
  lesen: { id: 21, part: 'lesen-4' },
  readingBatch: 3,
  shadowing: true,
  speaking: { id: 9, part: 'sprechen-2' },
  writing: { id: 4 },
}
const nothing: DayBasis = { cards: 0, grammar: null, hoeren: null, lesen: null, readingBatch: null, shadowing: false, speaking: null, writing: null }
const day = '2026-06-01'
const sum = (entries: { minutes: number }[]) => entries.reduce((total, { minutes }) => total + minutes, 0)

describe('the plan for a day (#136)', () => {
  test('lists what there is to do, each with its minutes and its page', () => {
    expect(planDay({ basis: everything, day, minutes: 120, shortDay: false }).map(({ href, kind }) => [kind, href])).toEqual([
      ['review', '/review'],
      ['grammar', '/grammar/adjective-endings'],
      ['lesen', '/exams/dtz-b1/practise/reading/21'],
      ['hoeren', '/exams/dtz-b1/practise/listening/31'],
      ['speaking', '/exams/dtz-b1/practise/speaking/9'],
      ['writing', '/exams/dtz-b1/practise/writing/4'],
      ['shadowing', '/shadowing'],
      ['reading', '/batches/3/reading'],
    ])
  })

  test('leaves out what there is nothing of', () => {
    const kinds = (basis: Partial<DayBasis>) => planDay({ basis: { ...everything, ...basis }, day, minutes: 120, shortDay: false }).map(({ kind }) => kind)
    expect(kinds({ cards: 0 })).not.toContain('review')
    expect(kinds({ speaking: null })).toEqual(['review', 'grammar', 'lesen', 'hoeren', 'writing', 'shadowing', 'reading'])
    expect(kinds({ lesen: null })).not.toContain('lesen')
    expect(kinds({ hoeren: null })).not.toContain('hoeren')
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

  test('speaking is never left out while there is a task, from 10 minutes on (#149)', () => {
    for (let date = 1; date <= 28; date += 1) {
      for (const minutes of [10, 15, 20, 30, 45, 60, 120]) {
        for (const shortDay of [false, true]) {
          if (shortDay && minutes < 20) continue
          const kinds = planDay({ basis: everything, day: `2026-02-${String(date).padStart(2, '0')}`, minutes, shortDay }).map(({ kind }) => kind)
          expect(kinds).toContain('speaking')
        }
      }
    }
    // Five minutes are the reviews' alone, and without reviews speaking's.
    expect(planDay({ basis: everything, day, minutes: 10, shortDay: true }).map(({ kind }) => kind)).toEqual(['review'])
    expect(planDay({ basis: { ...everything, cards: 0 }, day, minutes: 10, shortDay: true })).toMatchObject([{ kind: 'speaking', minutes: 5 }])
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
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07']
    const plans = days.map((date) => planDay({ basis: everything, day: date, minutes: 20, shortDay: false }).map(({ kind }) => kind))
    expect(plans.every((kinds) => kinds[0] === 'review')).toBe(true)
    expect(new Set(plans.flat())).toEqual(new Set(['review', 'grammar', 'lesen', 'hoeren', 'speaking', 'writing', 'shadowing', 'reading']))
  })

  test('with little time each thing still gets its turn, with less than its usual minutes; the shortest day is the reviews\' and speaking\'s', () => {
    const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07']
    for (const date of days) {
      expect(planDay({ basis: everything, day: date, minutes: 10, shortDay: false }).map(({ kind, minutes }) => [kind, minutes])).toEqual([['review', 5], ['speaking', 5]])
    }
    const turns = days.map((date) => planDay({ basis: everything, day: date, minutes: 20, shortDay: false }).map(({ kind, minutes }) => [kind, minutes]))
    expect(turns).toEqual(expect.arrayContaining([[['review', 5], ['grammar', 8], ['speaking', 7]]]))
  })

  test('the turn goes to the next thing when there is nothing of the one that has it', () => {
    const basis = { ...nothing, grammar: everything.grammar }
    for (const date of ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']) {
      expect(planDay({ basis, day: date, minutes: 10, shortDay: false })).toMatchObject([{ kind: 'grammar', minutes: 10 }])
    }
  })

  /** Looks at the plan again and again during one day, as the page does, with what there is and the time at each look. */
  const looks = (date: string, steps: { basis: DayBasis; held?: PlanKind[]; minutes: number; shortDay?: boolean }[]) => {
    let shown: PlanKind[] = []
    return steps.map(({ basis, held, minutes, shortDay = false }) => {
      const entries = planDay({ basis, day: date, held, minutes, shortDay, shown })
      shown = shownKinds(date, basis, shown, entries)
      return entries
    })
  }
  const kindsOf = (entries: { kind: PlanKind }[]) => entries.map(({ kind }) => kind)
  const fiveDays = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05']

  test('what arrives during the day never pushes out what is shown: it only gets time that is free', () => {
    const early: DayBasis = { ...everything, cards: 0, speaking: null }
    for (const date of fiveDays) {
      for (const minutes of [10, 15, 20, 30, 45, 60, 120]) {
        const [before, after] = looks(date, [{ basis: early, minutes }, { basis: everything, minutes }])
        expect(kindsOf(after)).toEqual(expect.arrayContaining(kindsOf(before)))
        expect(sum(after)).toBeLessThanOrEqual(minutes)
      }
      // With time left, both come.
      expect(kindsOf(looks(date, [{ basis: early, minutes: 120 }, { basis: everything, minutes: 120 }])[1])).toEqual(['review', 'grammar', 'lesen', 'hoeren', 'speaking', 'writing', 'shadowing', 'reading'])
    }
  })

  test('what comes back after it was gone waits for free time too', () => {
    const only = (kind: 'grammar' | 'shadowing'): DayBasis => ({ ...nothing, [kind]: everything[kind] })
    const both: DayBasis = { ...nothing, grammar: everything.grammar, shadowing: true }
    for (const date of fiveDays) {
      const plans = looks(date, [only('grammar'), only('shadowing'), both].map((basis) => ({ basis, minutes: 10 })))
      expect(kindsOf(plans[2])).toContain('shadowing')
    }
  })

  test('a short day taken back shows again what there was', () => {
    for (const date of fiveDays) {
      const [before, , after] = looks(date, [false, true, false].map((shortDay) => ({ basis: everything, minutes: 40, shortDay })))
      expect(after).toEqual(before)
    }
  })

  test('what has been ticked today stays, with any time, and the plan still fits it', () => {
    const held: PlanKind[] = ['review', 'grammar', 'lesen', 'speaking', 'shadowing', 'reading']
    for (const date of fiveDays) {
      for (const kind of held) {
        const [, short] = looks(date, [{ basis: everything, minutes: 120 }, { basis: everything, held: [kind], minutes: 10, shortDay: true }])
        expect(kindsOf(short)).toContain(kind)
        expect(sum(short)).toBeLessThanOrEqual(5)
      }
      const [, all] = looks(date, [{ basis: everything, minutes: 120 }, { basis: everything, held, minutes: 10, shortDay: true }])
      expect(kindsOf(all)).toEqual(held)
      // Six things in five minutes: a minute each is the least.
      expect(sum(all)).toBe(held.length)
      expect(all.every(({ minutes }) => minutes > 0)).toBe(true)
    }
  })

  test('ticking something changes nothing else in the plan', () => {
    for (const date of fiveDays) {
      for (const minutes of [10, 20, 45, 120]) {
        const [plan] = looks(date, [{ basis: everything, minutes }])
        for (const { kind } of plan) expect(looks(date, [{ basis: everything, minutes }, { basis: everything, held: [kind], minutes }])[1]).toEqual(plan)
      }
    }
  })

  test('says what there was no time for, and how much it needs', () => {
    const plan = { basis: everything, day, minutes: 10, shortDay: false }
    const planned = planDay(plan).map(({ kind }) => kind)
    const left = leftOut(everything, planDay(plan))
    expect([...planned, ...left.map(({ kind }) => kind)].sort()).toEqual(['grammar', 'hoeren', 'lesen', 'reading', 'review', 'shadowing', 'speaking', 'writing'])
    expect(leftOut(everything, [])).toEqual([
      { kind: 'review', minutes: 5 }, { kind: 'grammar', minutes: 15 }, { kind: 'lesen', minutes: 10 }, { kind: 'hoeren', minutes: 10 }, { kind: 'speaking', minutes: 10 }, { kind: 'writing', minutes: 15 }, { kind: 'shadowing', minutes: 5 }, { kind: 'reading', minutes: 5 },
    ])
    expect(leftOut(nothing, [])).toEqual([])
    expect(leftOut(everything, planDay({ ...plan, minutes: 120 }))).toEqual([])
  })

  describe('"Leben in Deutschland" (#152)', () => {
    const withLid = (first: boolean): DayBasis => ({ ...everything, lid: { first } })

    test('has an entry of its own, at most 15 minutes, however much time there is', () => {
      for (const date of fiveDays) {
        const plan = planDay({ basis: withLid(false), day: date, minutes: 600, shortDay: false })
        expect(plan.find(({ kind }) => kind === 'lid')).toEqual({ href: '/exams/lid', kind: 'lid', minutes: 15 })
      }
    })

    test('gets more while its date is before the German test’s', () => {
      const plan = planDay({ basis: withLid(true), day, minutes: 600, shortDay: false })
      expect(plan.find(({ kind }) => kind === 'lid')?.minutes).toBe(30)
    })

    test('takes its turn with the rest on short days, and the plan still fits', () => {
      const days = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07', '2026-06-08', '2026-06-09']
      const plans = days.map((date) => planDay({ basis: withLid(false), day: date, minutes: 20, shortDay: false }))
      expect(plans.flat().map(({ kind }) => kind)).toContain('lid')
      for (const plan of plans) expect(sum(plan)).toBeLessThanOrEqual(20)
      expect(leftOut(withLid(false), [])).toContainEqual({ kind: 'lid', minutes: 5 })
    })

    test('without it, every plan is as it was', () => {
      for (const date of fiveDays) {
        for (const minutes of [10, 20, 45]) {
          expect(planDay({ basis: { ...everything, lid: null }, day: date, minutes, shortDay: false })).toEqual(planDay({ basis: everything, day: date, minutes, shortDay: false }))
        }
      }
    })
  })
})

describe('the plan adapts to readiness (#161)', () => {
  const minutesOf = (plan: { kind: PlanKind; minutes: number }[], kind: PlanKind) => plan.find((entry) => entry.kind === kind)?.minutes ?? 0
  const days = Array.from({ length: 14 }, (_, index) => `2026-02-${String(index + 1).padStart(2, '0')}`)
  const lengths = [10, 20, 30, 45, 60, 90, 120, 200]

  test('without readiness data the plan stays as it was', () => {
    for (const date of days) {
      for (const minutes of lengths) {
        const plain = planDay({ basis: everything, day: date, minutes, shortDay: false })
        expect(planDay({ basis: { ...everything, gaps: {} }, day: date, minutes, shortDay: false })).toEqual(plain)
        expect(planDay({ basis: { ...everything, gaps: undefined }, day: date, minutes, shortDay: false })).toEqual(plain)
      }
    }
  })

  test('a clear weak area gets more of the time; the areas at B1 keep their fewest minutes; nothing is dropped', () => {
    const gaps = { hoeren: 0, lesen: 0.4, speaking: 0, writing: 0 }
    for (const date of days) {
      for (const minutes of lengths) {
        const plain = planDay({ basis: everything, day: date, minutes, shortDay: false })
        const weighted = planDay({ basis: { ...everything, gaps }, day: date, minutes, shortDay: false })
        expect(sum(weighted)).toBeLessThanOrEqual(minutes)
        expect(weighted.map(({ kind }) => kind)).toEqual(plain.map(({ kind }) => kind))
        expect(minutesOf(weighted, 'lesen')).toBeGreaterThanOrEqual(minutesOf(plain, 'lesen'))
        expect(minutesOf(weighted, 'review')).toBe(minutesOf(plain, 'review'))
        for (const atB1 of ['hoeren', 'speaking', 'writing'] as const) expect(minutesOf(weighted, atB1)).toBeLessThanOrEqual(minutesOf(plain, atB1))
      }
    }
    // With two hours, reading has more than its usual most, and listening, at B1, only its fewest.
    const day120 = planDay({ basis: { ...everything, gaps }, day, minutes: 120, shortDay: false })
    expect(minutesOf(day120, 'lesen')).toBeGreaterThan(20)
    expect(minutesOf(day120, 'hoeren')).toBe(10)
  })

  test('the larger gap comes first', () => {
    const plan = planDay({ basis: { ...everything, gaps: { hoeren: 0.2, lesen: 0.5, speaking: 0.1, writing: 0.3 } }, day, minutes: 120, shortDay: false })
    expect(minutesOf(plan, 'lesen')).toBeGreaterThan(minutesOf(plan, 'hoeren'))
    expect(minutesOf(plan, 'lesen') - 10).toBeGreaterThanOrEqual(minutesOf(plan, 'speaking') - 10)
  })

  test('no weak area: the exam areas keep their fewest minutes, and the rest of the day goes elsewhere', () => {
    const plan = planDay({ basis: { ...everything, gaps: { hoeren: 0, lesen: 0, speaking: 0, writing: 0 } }, day, minutes: 120, shortDay: false })
    expect(sum(plan)).toBe(120)
    expect([minutesOf(plan, 'hoeren'), minutesOf(plan, 'lesen'), minutesOf(plan, 'speaking'), minutesOf(plan, 'writing')]).toEqual([10, 10, 10, 15])
  })

  test('the plan still fills the minutes: time the areas at B1 do not take goes elsewhere, else as it was', () => {
    const atB1 = { hoeren: 0, lesen: 0, speaking: 0, writing: 0 }
    for (const basis of [{ ...everything, cards: 0 }, { ...everything, cards: 0, grammar: null, readingBatch: null, shadowing: false }]) {
      for (const date of days) {
        for (const minutes of lengths) {
          const plain = sum(planDay({ basis, day: date, minutes, shortDay: false }))
          expect(sum(planDay({ basis: { ...basis, gaps: atB1 }, day: date, minutes, shortDay: false })), `${date} ${minutes}`).toBe(plain)
          expect(sum(planDay({ basis: { ...basis, gaps: { ...atB1, lesen: 0.4 } }, day: date, minutes, shortDay: false })), `${date} ${minutes}`).toBeGreaterThanOrEqual(plain)
        }
      }
    }
    expect(sum(planDay({ basis: { ...everything, cards: 0, gaps: atB1 }, day, minutes: 120, shortDay: false }))).toBe(120)
  })

  test('"Leben in Deutschland" keeps its limit of 15 minutes however large its gap, and reviews stay as they are', () => {
    const plan = planDay({ basis: { ...everything, gaps: { lid: 1 }, lid: { first: false } }, day, minutes: 200, shortDay: false })
    expect(minutesOf(plan, 'lid')).toBeLessThanOrEqual(15)
    expect(minutesOf(plan, 'review')).toBe(minutesOf(planDay({ basis: { ...everything, lid: { first: false } }, day, minutes: 200, shortDay: false }), 'review'))
  })
})
