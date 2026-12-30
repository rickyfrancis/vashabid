import { describe, expect, test } from 'vitest'

import { teileOverTime, weakestOf, type CountedSheet } from './over-time'
import { questionsOf, type SheetPart } from './table'

/** A sheet of these Teile on a day of June, with `right` of each Teil's questions right, from the first on. */
function sheet(day: number, right: Partial<Record<SheetPart, number>>, more: Partial<CountedSheet> = {}): CountedSheet {
  const parts = Object.keys(right) as SheetPart[]
  const results = Object.fromEntries(parts.flatMap((part) => questionsOf([part]).map(({ number }, at) => [number, at < right[part]!])))
  return { day: `2026-06-${String(day).padStart(2, '0')}`, firstParts: parts, id: day, leftOut: false, results, ...more }
}

const of = (sheets: CountedSheet[], part: SheetPart) => teileOverTime(sheets).find((teil) => teil.part === part)

describe('the Teile over time (#259)', () => {
  test('have the share of each first try that is not left out, the oldest first', () => {
    const sheets = [
      sheet(3, { 'hoeren-1': 4, 'lesen-4': 1 }),
      sheet(1, { 'hoeren-1': 2 }),
      sheet(4, { 'hoeren-1': 0 }, { firstParts: [] }),
      sheet(5, { 'hoeren-1': 0 }, { leftOut: true }),
    ]
    expect(of(sheets, 'hoeren-1')!.points).toEqual([
      { day: '2026-06-01', right: 2, sheet: 1, total: 4 },
      { day: '2026-06-03', right: 4, sheet: 3, total: 4 },
    ])
    expect(teileOverTime(sheets).map(({ part }) => part)).toEqual(['hoeren-1', 'lesen-4'])
  })

  test('take of a sheet only the Teile it tried for the first time', () => {
    const sheets = [sheet(1, { 'hoeren-1': 2 }), sheet(2, { 'hoeren-1': 4, 'hoeren-2': 1 }, { firstParts: ['hoeren-2'] })]
    expect(of(sheets, 'hoeren-1')!.points.map(({ sheet }) => sheet)).toEqual([1])
    expect(of(sheets, 'hoeren-2')!.points).toEqual([{ day: '2026-06-02', right: 1, sheet: 2, total: 5 }])
  })

  test('are of late what the newest sheets have, until they have 12 questions of the Teil', () => {
    // Four questions each: the newest three are 12, so the oldest, all wrong, is of late no more.
    const sheets = [1, 2, 3, 4].map((day) => sheet(day, { 'hoeren-1': day === 1 ? 0 : 3 }))
    expect(of(sheets, 'hoeren-1')!.ofLate).toEqual({ right: 9, total: 12 })
    // Five questions each: two are 10, a third makes 15.
    expect(of([1, 2, 3, 4].map((day) => sheet(day, { 'lesen-1': day })), 'lesen-1')!.ofLate).toEqual({ right: 9, total: 15 })
  })

  test('say nothing of late with fewer than 8 questions', () => {
    expect(of([sheet(1, { 'hoeren-4': 0 }), sheet(2, { 'hoeren-4': 0 })], 'hoeren-4')!.ofLate).toBeNull()
    expect(of([1, 2, 3].map((day) => sheet(day, { 'hoeren-4': 0 })), 'hoeren-4')!.ofLate).toEqual({ right: 0, total: 9 })
  })

  test('name as weakest the lowest share among those with enough', () => {
    // Hören 3 has 8 questions, Lesen 1 has 5 (not enough, though all wrong), Lesen 5 has 6.
    const sheets = [sheet(1, { 'hoeren-3': 4, 'lesen-1': 0, 'lesen-5': 3 }), sheet(2, { 'lesen-5': 2 })]
    expect(weakestOf(teileOverTime(sheets))).toMatchObject({ ofLate: { right: 5, total: 12 }, part: 'lesen-5' })
  })

  test('name none where every share is at the B1 line or above, 33 of 45, or nothing is enough', () => {
    // 11 of 15 is exactly 33 of 45.
    const onTheLine = [sheet(1, { 'lesen-1': 4 }), sheet(2, { 'lesen-1': 4 }), sheet(3, { 'lesen-1': 3 })]
    expect(weakestOf(teileOverTime(onTheLine))).toBeNull()
    const below = [sheet(1, { 'lesen-1': 4 }), sheet(2, { 'lesen-1': 3 }), sheet(3, { 'lesen-1': 3 })]
    expect(weakestOf(teileOverTime(below))).toMatchObject({ part: 'lesen-1' })
    expect(weakestOf(teileOverTime([sheet(1, { 'hoeren-1': 0 })]))).toBeNull()
  })

  test('of two equally weak, name the one with more questions behind it', () => {
    const sheets = [sheet(1, { 'hoeren-3': 4 }), sheet(2, { 'lesen-5': 3 }), sheet(3, { 'lesen-5': 3 })]
    expect(weakestOf(teileOverTime(sheets))!.part).toBe('lesen-5')
  })
})
