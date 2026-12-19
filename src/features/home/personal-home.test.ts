import { describe, expect, it } from 'vitest'
import { personalHome } from './personal-home'

const now = new Date('2026-03-10T12:00:00Z')

describe('personalHome', () => {
  it('prefers review when cards are due', () => {
    const result = personalHome({
      preview: { dueCards: 12, newWords: 5 },
      reviewDays: [],
      now,
    })

    expect(result).toEqual({
      continue: { kind: 'review', count: 12 },
      today: { due: 12, new: 5, done: false },
      activity: { last7: 0, streak: 0 },
    })
  })

  it('falls back to new when nothing is due', () => {
    const result = personalHome({
      preview: { dueCards: 0, newWords: 8, newCollocationCards: 3 },
      reviewDays: [],
      now,
    })

    expect(result.continue).toEqual({ kind: 'new', count: 11 })
    expect(result.today).toEqual({ due: 0, new: 11, done: false })
  })

  it('sums all optional new card counts and marks done when empty', () => {
    const result = personalHome({
      preview: {
        dueCards: 0,
        newWords: 1,
        newCollocationCards: 2,
        newFormCards: 3,
        newPhraseCards: 4,
      },
      reviewDays: [],
      now,
    })

    expect(result.today).toEqual({ due: 0, new: 10, done: false })
    expect(result.continue).toEqual({ kind: 'new', count: 10 })
  })

  it('marks done and browses when due and new are both zero', () => {
    const result = personalHome({
      preview: { dueCards: 0, newWords: 0 },
      reviewDays: [],
      now,
    })

    expect(result.today).toEqual({ due: 0, new: 0, done: true })
    expect(result.continue).toEqual({ kind: 'browse', count: 0 })
  })

  it('handles a null preview', () => {
    const result = personalHome({
      preview: null,
      reviewDays: [{ day: '2026-03-10', reviews: 4 }],
      now,
    })

    expect(result).toEqual({
      continue: { kind: 'browse', count: 0 },
      today: { due: 0, new: 0, done: false },
      activity: { last7: 4, streak: 1 },
    })
  })

  it('sums the seven UTC days ending today, inclusive', () => {
    const result = personalHome({
      preview: { dueCards: 1, newWords: 0 },
      reviewDays: [
        { day: '2026-03-03', reviews: 100 },
        { day: '2026-03-04', reviews: 1 },
        { day: '2026-03-05', reviews: 2 },
        { day: '2026-03-06', reviews: 3 },
        { day: '2026-03-07', reviews: 4 },
        { day: '2026-03-08', reviews: 5 },
        { day: '2026-03-09', reviews: 6 },
        { day: '2026-03-10', reviews: 7 },
        { day: '2026-03-11', reviews: 100 },
      ],
      now,
    })

    expect(result.activity.last7).toBe(28)
  })

  it('counts a streak ending yesterday when today has no reviews', () => {
    const result = personalHome({
      preview: { dueCards: 0, newWords: 0 },
      reviewDays: [
        { day: '2026-03-06', reviews: 2 },
        { day: '2026-03-07', reviews: 0 },
        { day: '2026-03-08', reviews: 3 },
        { day: '2026-03-09', reviews: 4 },
      ],
      now,
    })

    expect(result.activity).toEqual({ last7: 9, streak: 2 })
  })
})
