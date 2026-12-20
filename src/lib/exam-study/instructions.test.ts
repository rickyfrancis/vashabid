import { expect, test } from 'vitest'

import { gradingCriteriaText } from '@/features/exam-area/writing/instructions'
import { letterInstructions, situationsInstructions } from './instructions'

test("the letter brief carries the grader's own criteria, not a copy of them", () => {
  expect(letterInstructions).toContain(gradingCriteriaText)
})

test('the letter brief has the rules of the issue', () => {
  for (const rule of ['100 to 140 words', 'weil', 'deshalb', 'damit', 'B1 and not C1', 'Never plant a mistake', 'Invent names', 'published practice material', 'at least 16 of 20 points', 'B1-good']) {
    expect(letterInstructions).toContain(rule)
  }
})

test('both briefs are generic: no task, no name, no exam content of anyone', () => {
  for (const brief of [letterInstructions, situationsInstructions]) {
    expect(brief).not.toMatch(/@|https?:|\d{4}-\d{2}-\d{2}/)
  }
})
