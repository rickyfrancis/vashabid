import { describe, expect, test } from 'vitest'

import { isMockSuggested } from './mock-rhythm'

const today = '2026-06-01'
const suggested = (examDate: null | string, lastMock: null | string = null, skipped: null | string = null) => isMockSuggested({ examDate, lastMock, skipped, today })

describe('mock exams on a rhythm towards the exam (#161)', () => {
  test('none without an exam date, on the last two days before it, or after it', () => {
    expect(suggested(null)).toBe(false)
    expect(suggested('2026-06-03')).toBe(false)
    expect(suggested('2026-06-01')).toBe(false)
    expect(suggested('2026-05-20')).toBe(false)
  })

  test('in the last six weeks one a week', () => {
    expect(suggested('2026-07-01')).toBe(true)
    expect(suggested('2026-07-01', '2026-05-26')).toBe(false)
    expect(suggested('2026-07-01', '2026-05-25')).toBe(true)
  })

  test('never two on one day', () => {
    expect(suggested('2026-06-10', '2026-06-01')).toBe(false)
  })

  test('from twelve to six weeks before, one every two weeks; earlier none', () => {
    expect(suggested('2026-08-01')).toBe(true)
    expect(suggested('2026-08-01', '2026-05-22')).toBe(false)
    expect(suggested('2026-08-01', '2026-05-18')).toBe(true)
    expect(suggested('2026-09-01')).toBe(false)
  })

  test('skipped, it waits as long as after a mock', () => {
    expect(suggested('2026-07-01', null, '2026-05-28')).toBe(false)
    expect(suggested('2026-07-01', null, '2026-05-25')).toBe(true)
  })
})
