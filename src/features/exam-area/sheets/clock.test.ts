import { describe, expect, test } from 'vitest'

import { beginClock, clockedPartsOf, clockMsLeft, isLocked, splitByClock } from './clock'

const at = (time: string) => new Date(`2026-06-01T${time}Z`)
const change = (when: string) => ({ answer: 'a', at: at(when).getTime() })

describe('the exam clock of an answer sheet', () => {
  test('gives Lesen 45 minutes and Schreiben 30, each from when it is begun', () => {
    const lesen = beginClock({}, 'lesen', at('10:00:00'))
    expect(lesen).toEqual({ lesen: { endsAt: at('10:45:00').toISOString(), startedAt: at('10:00:00').toISOString() } })
    const both = beginClock(lesen, 'schreiben', at('10:20:00'))
    expect(both.schreiben).toEqual({ endsAt: at('10:50:00').toISOString(), startedAt: at('10:20:00').toISOString() })
    expect(both.lesen).toEqual(lesen.lesen)
  })

  test('is not begun anew: what is running or over stays', () => {
    const begun = beginClock({}, 'lesen', at('10:00:00'))
    expect(beginClock(begun, 'lesen', at('10:30:00'))).toBe(begun)
  })

  test('is shortened by the factor of tests', () => {
    expect(beginClock({}, 'schreiben', at('10:00:00'), 0.1).schreiben!.endsAt).toBe(at('10:03:00').toISOString())
  })

  test('knows what is left, and nothing of a part that is not begun', () => {
    const clocks = beginClock({}, 'lesen', at('10:00:00'))
    expect(clockMsLeft(clocks, 'lesen', at('10:44:00'))).toBe(60_000)
    expect(clockMsLeft(clocks, 'lesen', at('11:00:00'))).toBe(0)
    expect(clockMsLeft(clocks, 'schreiben', at('11:00:00'))).toBeNull()
  })

  test('locks a part at its end, after the few seconds in which an answer is on its way', () => {
    const clocks = beginClock({}, 'lesen', at('10:00:00'))
    expect(isLocked(clocks, 'lesen', at('10:45:05'))).toBe(false)
    expect(isLocked(clocks, 'lesen', at('10:45:06'))).toBe(true)
    expect(isLocked(clocks, 'schreiben', at('12:00:00'))).toBe(false)
    expect(isLocked(undefined, 'lesen', at('12:00:00'))).toBe(false)
  })

  test('refuses the marks of a locked part and takes the others: Hören never has a clock', () => {
    const clocks = beginClock({}, 'lesen', at('10:00:00'))
    const changes = { '1': change('10:46:00'), '21': change('10:46:00'), '45': change('10:40:00') }
    expect(splitByClock(changes, clocks, at('10:44:00'))).toEqual({ refused: [], taken: changes })
    expect(splitByClock(changes, clocks, at('10:46:00'))).toEqual({ refused: ['21', '45'], taken: { '1': changes['1'] } })
  })

  test('is for Lesen and Schreiben alone, and only for what the sheet has', () => {
    expect(clockedPartsOf(['hoeren-1', 'hoeren-2'], false)).toEqual([])
    expect(clockedPartsOf(['hoeren-1', 'lesen-4'], false)).toEqual(['lesen'])
    expect(clockedPartsOf([], true)).toEqual(['schreiben'])
    expect(clockedPartsOf(['lesen-1'], true)).toEqual(['lesen', 'schreiben'])
  })
})
