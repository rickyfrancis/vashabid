import { describe, expect, test } from 'vitest'

import { againOn, firstTry, partToPractise, type FinishedAttempt } from './progress'

/** An attempt that finished on a day of June, with what was right by item. */
const attempt = (day: number, results: Record<number, boolean>, extra: Partial<FinishedAttempt> = {}): FinishedAttempt => ({
  day: `2026-06-${String(day).padStart(2, '0')}`,
  number: day,
  part: 'lesen-1',
  results,
  task: 5,
  ...extra,
})

describe('when a wrong item comes back (#139)', () => {
  test('after 3 days, and after another 10 once it was right', () => {
    expect(againOn([attempt(1, { 0: false, 1: true })])).toEqual({ 0: '2026-06-04' })
    expect(againOn([attempt(1, { 0: false }), attempt(4, { 0: true })])).toEqual({ 0: '2026-06-14' })
    expect(againOn([attempt(1, { 0: false }), attempt(4, { 0: true }), attempt(14, { 0: true })])).toEqual({})
  })

  test('wrong again begins from the start', () => {
    expect(againOn([attempt(1, { 0: false }), attempt(4, { 0: false })])).toEqual({ 0: '2026-06-07' })
    expect(againOn([attempt(1, { 0: false }), attempt(4, { 0: true }), attempt(14, { 0: false })])).toEqual({ 0: '2026-06-17' })
  })

  test('right before its day counts for nothing: it is still in the memory', () => {
    expect(againOn([attempt(1, { 0: false }), attempt(2, { 0: true })])).toEqual({ 0: '2026-06-04' })
    expect(againOn([attempt(1, { 0: false }), attempt(4, { 0: true }), attempt(5, { 0: true })])).toEqual({ 0: '2026-06-14' })
  })

  test('an item that was not asked stays as it was, and the order of the attempts does not matter', () => {
    expect(againOn([attempt(4, { 1: true }), attempt(1, { 0: false, 1: false })])).toEqual({ 0: '2026-06-04', 1: '2026-06-14' })
  })
})

describe('right at first try', () => {
  test('counts the items of tasks never seen before, for each part', () => {
    const attempts = [
      attempt(1, { 0: true, 1: false, 2: true, 3: true, 4: true }, { number: 1, task: 1 }),
      attempt(1, { 0: true, 1: true, 2: true, 3: true, 4: false }, { number: 1, task: 2 }),
      attempt(9, { 1: true }, { number: 2, task: 1 }),
      attempt(1, { 0: true, 1: true, 2: true }, { number: 1, part: 'lesen-4', task: 3 }),
    ]
    expect(firstTry(attempts, 'lesen-1')).toEqual({ isEnough: true, right: 8, total: 10 })
    expect(firstTry(attempts, 'lesen-4')).toEqual({ isEnough: false, right: 3, total: 3 })
    expect(firstTry(attempts, 'lesen-5')).toEqual({ isEnough: false, right: 0, total: 0 })
  })
})

describe('the part that needs practice most', () => {
  const part = (key: 'lesen-1' | 'lesen-2' | 'lesen-3', right: number, total: number, hasNew = true) => ({ firstTry: { isEnough: total >= 10, right, total }, hasNew, part: key })

  test('is one that is little known yet, the least known first', () => {
    expect(partToPractise([part('lesen-1', 1, 20), part('lesen-2', 5, 5), part('lesen-3', 2, 2)])).toBe('lesen-3')
  })

  test('is else the one with the fewest right at first try', () => {
    expect(partToPractise([part('lesen-1', 9, 10), part('lesen-2', 11, 20), part('lesen-3', 6, 10)])).toBe('lesen-2')
  })

  test('is one with something new to do, if there is any', () => {
    expect(partToPractise([part('lesen-1', 1, 10, false), part('lesen-2', 9, 10)])).toBe('lesen-2')
    expect(partToPractise([part('lesen-1', 1, 10, false), part('lesen-2', 9, 10, false)])).toBe('lesen-1')
    expect(partToPractise([])).toBeNull()
  })
})
