import { describe, expect, test } from 'vitest'

import { weekMinutes } from './week'

describe('the week chart (#174)', () => {
  test('is the last seven days up to today, the oldest first, with 0 for a day without minutes', () => {
    expect(weekMinutes({ '2026-06-01': 40, '2026-06-05': 25, '2026-05-20': 99 }, '2026-06-07')).toEqual([
      { day: '2026-06-01', minutes: 40 },
      { day: '2026-06-02', minutes: 0 },
      { day: '2026-06-03', minutes: 0 },
      { day: '2026-06-04', minutes: 0 },
      { day: '2026-06-05', minutes: 25 },
      { day: '2026-06-06', minutes: 0 },
      { day: '2026-06-07', minutes: 0 },
    ])
  })

  test('crosses a month and a year', () => {
    expect(weekMinutes({}, '2027-01-02').map(({ day }) => day)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
})
