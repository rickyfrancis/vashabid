import { describe, expect, test } from 'vitest'

import {
  areaLevel,
  examResult,
  hoerenLesenPoints,
  overallResult,
  schreibenPoints,
  sprechenPoints,
  type ExamLevel,
} from './scoring'

describe('the level in each level area', () => {
  test.each([
    ['hoeren-lesen', 0, 'below-A2'],
    ['hoeren-lesen', 19, 'below-A2'],
    ['hoeren-lesen', 20, 'A2'],
    ['hoeren-lesen', 32, 'A2'],
    ['hoeren-lesen', 33, 'B1'],
    ['hoeren-lesen', 45, 'B1'],
    ['schreiben', 6, 'below-A2'],
    ['schreiben', 7, 'A2'],
    ['schreiben', 14, 'A2'],
    ['schreiben', 15, 'B1'],
    ['schreiben', 20, 'B1'],
    ['sprechen', 34.5, 'below-A2'],
    ['sprechen', 35, 'A2'],
    ['sprechen', 74.5, 'A2'],
    ['sprechen', 75, 'B1'],
    ['sprechen', 100, 'B1'],
  ] as const)('%s with %s points is %s', (area, points, level) => {
    expect(areaLevel(area, points)).toBe(level)
  })

  test.each([
    ['hoeren-lesen', 46],
    ['hoeren-lesen', 32.5],
    ['schreiben', 21],
    ['schreiben', 14.5],
    ['sprechen', 100.5],
    ['sprechen', 74.9],
    ['sprechen', -1],
    ['sprechen', Number.NaN],
  ] as const)('%s cannot have %s points', (area, points) => {
    expect(() => areaLevel(area, points)).toThrow(RangeError)
  })
})

describe('the overall result since 1 November 2026', () => {
  // Hören/Lesen, Schreiben, Sprechen → the result, written out by hand from § 10 IntTestV (B1) and the exam handbook (A2).
  const table: [ExamLevel, ExamLevel, ExamLevel, ExamLevel][] = [
    ['B1', 'B1', 'B1', 'B1'],
    ['B1', 'A2', 'B1', 'B1'],
    ['A2', 'B1', 'B1', 'B1'],
    ['B1', 'below-A2', 'B1', 'A2'],
    ['below-A2', 'B1', 'B1', 'A2'],
    ['A2', 'A2', 'B1', 'A2'],
    ['A2', 'below-A2', 'B1', 'A2'],
    ['below-A2', 'A2', 'B1', 'A2'],
    ['below-A2', 'below-A2', 'B1', 'below-A2'],
    ['B1', 'B1', 'A2', 'A2'],
    ['B1', 'A2', 'A2', 'A2'],
    ['A2', 'B1', 'A2', 'A2'],
    ['B1', 'below-A2', 'A2', 'A2'],
    ['below-A2', 'B1', 'A2', 'A2'],
    ['A2', 'A2', 'A2', 'A2'],
    ['A2', 'below-A2', 'A2', 'A2'],
    ['below-A2', 'A2', 'A2', 'A2'],
    ['below-A2', 'below-A2', 'A2', 'below-A2'],
    ['B1', 'B1', 'below-A2', 'below-A2'],
    ['B1', 'A2', 'below-A2', 'below-A2'],
    ['A2', 'B1', 'below-A2', 'below-A2'],
    ['B1', 'below-A2', 'below-A2', 'below-A2'],
    ['below-A2', 'B1', 'below-A2', 'below-A2'],
    ['A2', 'A2', 'below-A2', 'below-A2'],
    ['A2', 'below-A2', 'below-A2', 'below-A2'],
    ['below-A2', 'A2', 'below-A2', 'below-A2'],
    ['below-A2', 'below-A2', 'below-A2', 'below-A2'],
  ]

  test('the table holds every combination once', () => {
    expect(new Set(table.map((row) => row.slice(0, 3).join())).size).toBe(27)
  })

  test.each(table)('Hören/Lesen %s, Schreiben %s, Sprechen %s: %s', (hoerenLesen, schreiben, sprechen, result) => {
    expect(overallResult({ 'hoeren-lesen': hoerenLesen, schreiben, sprechen })).toBe(result)
  })
})

describe('points', () => {
  test('Hören and Lesen give a point for every right answer; an empty or missing one gives none', () => {
    expect(hoerenLesenPoints(['a', 'richtig', 'x', 'c'], ['a', 'falsch', 'x', null])).toBe(2)
    expect(hoerenLesenPoints(['a', 'b'], ['a'])).toBe(1)
  })

  test('Schreiben adds four criteria of 0 to 5 whole points', () => {
    expect(schreibenPoints({ communication: 4, correctness: 3, task: 5, vocabulary: 3 })).toBe(15)
    expect(() => schreibenPoints({ communication: 6, correctness: 3, task: 5, vocabulary: 3 })).toThrow(RangeError)
    expect(() => schreibenPoints({ communication: 3.5, correctness: 3, task: 5, vocabulary: 3 })).toThrow(RangeError)
  })

  test('Sprechen adds the five steps and four criteria, with half points', () => {
    const full = {
      '1A': 5, '1B': 5, '2A': 10, '2B': 10, '3': 20, correctness: 15, fluency: 10, pronunciation: 10, vocabulary: 15,
    }
    expect(sprechenPoints(full)).toBe(85 + 15)
    expect(sprechenPoints({ ...full, '1A': 2.5, vocabulary: 0.5 })).toBe(83)
    expect(() => sprechenPoints({ ...full, '1A': 5.5 })).toThrow(RangeError)
    expect(() => sprechenPoints({ ...full, '3': 12.25 })).toThrow(RangeError)
  })

  test('points a person types in lead to the levels and the overall result', () => {
    expect(examResult({ 'hoeren-lesen': 33, schreiben: 7, sprechen: 75 })).toEqual({
      areas: {
        'hoeren-lesen': { level: 'B1', max: 45, points: 33 },
        schreiben: { level: 'A2', max: 20, points: 7 },
        sprechen: { level: 'B1', max: 100, points: 75 },
      },
      overall: 'B1',
    })
    expect(examResult({ 'hoeren-lesen': 33, schreiben: 6, sprechen: 75 }).overall).toBe('A2')
  })
})
