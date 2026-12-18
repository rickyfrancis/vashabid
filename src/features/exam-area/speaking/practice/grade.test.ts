import { describe, expect, test } from 'vitest'

import { gradeOf, gradingSchema, tooShortVerdict } from './grade'

const transcript = 'Auf dem Foto sehe ich einen Markt.\nIch kaufe meistens im Supermarkt ein, weil er lange offen ist.'
const judged = (level: string, quotes = ['sehe ich einen Markt']) => ({ level, quotes, reason: { english: 'Why.', german: 'Warum.' } })
const verdict = {
  aboutTask: true,
  better: [{ better: 'Ich kaufe meistens im Supermarkt ein, weil er abends lange geöffnet hat.', quote: 'weil er lange offen ist', why: { english: 'More precise.', german: 'Genauer.' } }],
  correctness: judged('A2'),
  fluency: judged('B1-good'),
  mistakes: [],
  tasks: { '2A': judged('B1'), '2B': judged('A2-good', ['im Supermarkt ein']) },
  vocabulary: judged('A1'),
}

describe('the grade of a spoken answer', () => {
  test('turns the levels into the official points: task completion per step, then fluency, correctness and vocabulary', () => {
    const grade = gradeOf('sprechen-2', gradingSchema('sprechen-2', transcript).parse(verdict))
    // The official table: 2A "B1 erfüllt" 8 of 10, 2B "A2 gut erfüllt" 6 of 10, fluency "B1 gut erfüllt" 10 of 10,
    // correctness "A2 erfüllt" 6 of 15, vocabulary "A1 erfüllt" 3 of 15.
    expect(grade.criteria.map(({ criterion, max, points }) => [criterion, points, max])).toEqual([
      ['2A', 8, 10],
      ['2B', 6, 10],
      ['fluency', 10, 10],
      ['correctness', 6, 15],
      ['vocabulary', 3, 15],
    ])
    expect(grade.zero).toBeNull()
    expect(grade.better).toHaveLength(1)
  })

  test('gives Teil 1 its own steps, of 5 points each', () => {
    const one = { ...verdict, tasks: { '1A': judged('B1-good'), '1B': judged('A2') } }
    const grade = gradeOf('sprechen-1', gradingSchema('sprechen-1', transcript).parse(one))
    expect(grade.criteria.slice(0, 2).map(({ criterion, max, points }) => [criterion, points, max])).toEqual([['1A', 5, 5], ['1B', 2, 5]])
    expect(gradingSchema('sprechen-1', transcript).safeParse(verdict).success).toBe(false)
  })

  test('is not graded on what the learner did not say', () => {
    const invented = { ...verdict, fluency: judged('B1', ['Das habe ich nie gesagt']) }
    expect(gradingSchema('sprechen-2', transcript).safeParse(invented).success).toBe(false)
    const betterOfNothing = { ...verdict, better: [{ ...verdict.better[0], quote: 'ganz andere Worte' }] }
    expect(gradingSchema('sprechen-2', transcript).safeParse(betterOfNothing).success).toBe(false)
    const four = { ...verdict, better: Array(4).fill(verdict.better[0]) }
    expect(gradingSchema('sprechen-2', transcript).safeParse(four).success).toBe(false)
  })

  test('is 0 in every criterion for an answer that has nothing to do with the task, or that is too short to judge', () => {
    const other = gradeOf('sprechen-2', gradingSchema('sprechen-2', transcript).parse({ ...verdict, aboutTask: false }))
    expect(other).toMatchObject({ zero: 'other-topic' })
    expect(other.criteria.every(({ points }) => points === 0)).toBe(true)
    const short = gradeOf('sprechen-1', tooShortVerdict)
    expect(short).toMatchObject({ better: [], mistakes: [], zero: 'too-short' })
    expect(short.criteria.map(({ criterion }) => criterion)).toEqual(['1A', '1B', 'fluency', 'correctness', 'vocabulary'])
  })
})
