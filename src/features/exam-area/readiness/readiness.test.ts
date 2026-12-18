import { describe, expect, test } from 'vitest'

import { planGaps, readiness, type Evidence } from './readiness'

const letter = (day: string, points: number, first = true): Evidence => ({ area: 'schreiben', day, first, kind: 'letter', max: 20, points })
const items = (area: 'hoeren' | 'lesen', day: string, right: number, total: number, first = true): Evidence => ({ area, day, first, kind: 'practice', max: total, points: right })

const today = '2026-06-15'
const of = (evidence: Evidence[], area: Evidence['area']) => readiness(evidence, { areas: ['hoeren', 'lesen', 'schreiben', 'sprechen', 'lid'], today }).find((each) => each.area === area)!

describe('readiness per area', () => {
  test('says nothing about an area until there is enough evidence for its rule', () => {
    // Schreiben needs two graded letters, Hören twenty items at first try.
    expect(of([letter('2026-06-10', 18)], 'schreiben').now).toBeNull()
    expect(of([items('hoeren', '2026-06-10', 18, 19)], 'hoeren').now).toBeNull()
    expect(of([], 'sprechen').now).toBeNull()
  })

  test('counts first attempts only: a repeat is shown but changes nothing', () => {
    const first = [letter('2026-06-01', 10), letter('2026-06-02', 12)]
    const withRepeat = [...first, letter('2026-06-03', 20, false)]
    expect(of(withRepeat, 'schreiben').now).toEqual(of(first, 'schreiben').now)
    expect(of(withRepeat, 'schreiben').results.map(({ counts }) => counts)).toEqual([true, true, false])
  })

  test('gives the level by the official lines and the gap to B1', () => {
    // 22 of 40 points: 11 of 20, A2 (7) but not B1 (15); 4 of 20 to go.
    const schreiben = of([letter('2026-06-01', 10), letter('2026-06-02', 12)], 'schreiben')
    expect(schreiben.now).toEqual({ gap: 4, level: 'A2', points: 11 })
    expect(schreiben.lines).toEqual({ A2: 7, B1: 15, max: 20 })
  })

  test('measures Hören and Lesen each by the share of the lines of Hören and Lesen together', () => {
    // B1 from 33 of 45: 73.3 %. 15 of 20 is 75 %, 14 of 20 is 70 %.
    expect(of([items('hoeren', '2026-06-01', 15, 20)], 'hoeren').now).toEqual({ gap: 0, level: 'B1', points: 75 })
    expect(of([items('lesen', '2026-06-01', 14, 20)], 'lesen').now).toEqual({ gap: 4, level: 'A2', points: 70 })
    expect(of([], 'lesen').lines).toEqual({ A2: 44.4, B1: 73.3, max: 100 })
  })

  test('decides the level of Hören and Lesen on the official 45 points: exactly on a line is that level', () => {
    // 22 of 30 is 33 of 45, B1; 33 of 45 itself; 20 of 45 is A2. Per cent is for showing only.
    expect(of([items('lesen', '2026-06-01', 22, 30)], 'lesen').now).toEqual({ gap: 0, level: 'B1', points: 73.3 })
    expect(of([items('hoeren', '2026-06-01', 33, 45)], 'hoeren').now).toEqual({ gap: 0, level: 'B1', points: 73.3 })
    // 44.4 %: 28.9 percentage points to 73.3 %, said as the whole ones still to go.
    expect(of([items('hoeren', '2026-06-01', 20, 45)], 'hoeren').now).toEqual({ gap: 29, level: 'A2', points: 44.4 })
    expect(of([items('hoeren', '2026-06-01', 19, 45)], 'hoeren').now?.level).toBe('below-A2')
    // One item under the line on 45 points is under it, however it rounds in per cent.
    expect(of([items('lesen', '2026-06-01', 32, 45)], 'lesen').now).toEqual({ gap: 3, level: 'A2', points: 71.1 })
  })

  test('an area exactly at B1 weighs nothing in the plan', () => {
    expect(planGaps(readiness([items('lesen', '2026-06-01', 22, 30)], { areas: ['lesen'], today }))).toEqual({ lesen: 0 })
  })

  test('takes the newest evidence that meets the rule: old results no longer weigh', () => {
    const evidence = [letter('2026-05-01', 0), letter('2026-05-02', 0), letter('2026-06-01', 16), letter('2026-06-02', 18)]
    expect(of(evidence, 'schreiben').now).toEqual({ gap: 0, level: 'B1', points: 17 })
  })

  test('"Leben in Deutschland" has its pass line, 15 of 33', () => {
    const lid = of([{ area: 'lid', day: '2026-06-01', first: true, kind: 'lid-test', max: 33, points: 14 }], 'lid')
    expect(lid.lines).toEqual({ A2: null, B1: 15, max: 33 })
    expect(lid.now).toEqual({ gap: 1, level: 'below', points: 14 })
  })

  test('the change since a week ago, once both have enough', () => {
    const evidence = [letter('2026-06-01', 10), letter('2026-06-02', 12), letter('2026-06-12', 16), letter('2026-06-13', 16)]
    expect(of(evidence, 'schreiben').change).toBe(5)
    expect(of(evidence.slice(2), 'schreiben').change).toBeNull()
  })

  test('only the areas asked for', () => {
    expect(readiness([], { areas: ['hoeren', 'lesen', 'schreiben', 'sprechen'], today }).map(({ area }) => area)).toEqual(['hoeren', 'lesen', 'schreiben', 'sprechen'])
  })
})

describe('the gaps the plan weighs (#161)', () => {
  test('the share of B1 still missing, for each area with enough data, by the entry of the plan it belongs to', () => {
    const areas = readiness(
      [letter('2026-06-01', 10), letter('2026-06-02', 12), items('lesen', '2026-06-01', 15, 20), { area: 'lid', day: '2026-06-01', first: true, kind: 'lid-test', max: 33, points: 33 }],
      { areas: ['hoeren', 'lesen', 'schreiben', 'sprechen', 'lid'], today },
    )
    // Schreiben: 11 of 20, 4 short of 15. Lesen: 75 %, at B1. Hören and Sprechen: not enough data.
    expect(planGaps(areas)).toEqual({ lesen: 0, lid: 0, writing: 4 / 15 })
  })
})
