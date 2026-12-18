import { describe, expect, test } from 'vitest'

import type { SpeakingGrade } from './grade'
import { MIN_ANSWERS, speakingProgress, type ProgressEntry } from './progress'

const grade = (points: number): SpeakingGrade => ({
  better: [],
  criteria: [
    { criterion: '1A', level: 'B1', max: 5, points, quotes: [], reason: null },
    { criterion: 'fluency', level: 'A2', max: 10, points: 4, quotes: [], reason: null },
  ],
  mistakes: [],
  zero: null,
})
const entry = (day: string, more: Partial<ProgressEntry> = {}): ProgressEntry => ({ day, grade: null, part: 'sprechen-1', wordsPerMinute: 80, ...more })

describe('progress in speaking', () => {
  test('is not enough yet while a part has fewer answers than three', () => {
    expect(MIN_ANSWERS).toBe(3)
    const progress = speakingProgress([entry('2026-12-01'), entry('2026-12-02')])
    expect(progress['sprechen-1']).toMatchObject({ answers: 2, isEnough: false })
    expect(progress['sprechen-2']).toEqual({ answers: 0, isEnough: false, latest: null, speed: [] })
  })

  test('the latest points per criterion, and words per minute over time, oldest first', () => {
    const progress = speakingProgress([
      entry('2026-12-03', { grade: grade(4), wordsPerMinute: 95 }),
      entry('2026-12-01', { grade: grade(2), wordsPerMinute: 70 }),
      entry('2026-12-02', { wordsPerMinute: null }),
      entry('2026-12-04', { part: 'sprechen-2', wordsPerMinute: 60 }),
    ])
    expect(progress['sprechen-1']).toEqual({
      answers: 3,
      isEnough: true,
      latest: { criteria: [{ criterion: '1A', max: 5, points: 4 }, { criterion: 'fluency', max: 10, points: 4 }], day: '2026-12-03' },
      speed: [{ day: '2026-12-01', wordsPerMinute: 70 }, { day: '2026-12-03', wordsPerMinute: 95 }],
    })
    expect(progress['sprechen-2'].speed).toEqual([{ day: '2026-12-04', wordsPerMinute: 60 }])
  })

  test('a grade of nothing, as for too few words, is no latest grade', () => {
    const tooShort = { ...grade(0), zero: 'too-short' as const }
    expect(speakingProgress([entry('2026-12-01', { grade: grade(3) }), entry('2026-12-02', { grade: tooShort })])['sprechen-1'].latest?.day).toBe('2026-12-01')
  })

  test('Teil 3 with the AI partner: its points, and no speed, since nothing of a conversation is timed (#155)', () => {
    const conversation: SpeakingGrade = { ...grade(0), criteria: [{ criterion: '3', level: 'B1', max: 20, points: 16, quotes: [], reason: null }] }
    const progress = speakingProgress([
      entry('2026-12-01', { grade: conversation, part: 'sprechen-3', wordsPerMinute: null }),
      entry('2026-12-02', { part: 'sprechen-3', wordsPerMinute: null }),
    ])
    expect(progress['sprechen-3']).toEqual({ answers: 2, isEnough: false, latest: { criteria: [{ criterion: '3', max: 20, points: 16 }], day: '2026-12-01' }, speed: [] })
  })
})

