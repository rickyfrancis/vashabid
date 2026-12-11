import { describe, expect, test } from 'vitest'

import { reviewsPerDay, streakOf, utcDay } from './review-days'

const NOW = new Date('2026-12-11T10:00:00.000Z')

describe('the day boundary', () => {
  test('is the UTC day, as the daily new-word limit counts it', () => {
    expect(utcDay(new Date('2026-12-11T00:00:00.000Z'))).toBe('2026-12-11')
    expect(utcDay(new Date('2026-12-10T23:59:59.999Z'))).toBe('2026-12-10')
    // 05:30 in Dhaka on the 11th is still the 10th in UTC.
    expect(utcDay(new Date('2026-12-11T05:30:00.000+06:00'))).toBe('2026-12-10')
  })
})

describe('reviews per day', () => {
  test('gives each of the last 30 days, oldest first, with no reviews as 0', () => {
    const days = reviewsPerDay(
      [
        { day: '2026-11-01', reviews: 9 },
        { day: '2026-11-12', reviews: 4 },
        { day: '2026-12-09', reviews: 12 },
        { day: '2026-12-11', reviews: 3 },
      ],
      NOW,
    )

    expect(days).toHaveLength(30)
    expect(days[0]).toEqual({ day: '2026-11-12', reviews: 4 })
    expect(days[1]).toEqual({ day: '2026-11-13', reviews: 0 })
    expect(days.slice(-3)).toEqual([
      { day: '2026-12-09', reviews: 12 },
      { day: '2026-12-10', reviews: 0 },
      { day: '2026-12-11', reviews: 3 },
    ])
  })
})

describe('the streak', () => {
  test('counts consecutive days with a review, ending today', () => {
    expect(
      streakOf(
        [
          { day: '2026-12-07', reviews: 1 },
          { day: '2026-12-09', reviews: 2 },
          { day: '2026-12-10', reviews: 5 },
          { day: '2026-12-11', reviews: 1 },
        ],
        NOW,
      ),
    ).toBe(3)
  })

  test('still runs when the last review was yesterday: today is not over', () => {
    expect(
      streakOf(
        [
          { day: '2026-12-09', reviews: 2 },
          { day: '2026-12-10', reviews: 5 },
        ],
        NOW,
      ),
    ).toBe(2)
  })

  test('is broken by a day without reviews before yesterday', () => {
    expect(streakOf([{ day: '2026-12-09', reviews: 2 }], NOW)).toBe(0)
    expect(streakOf([], NOW)).toBe(0)
  })

  test('crosses months and years', () => {
    const days = ['2025-12-30', '2025-12-31', '2026-01-01'].map((day) => ({ day, reviews: 1 }))

    expect(streakOf(days, new Date('2026-01-01T08:00:00.000Z'))).toBe(3)
  })
})
