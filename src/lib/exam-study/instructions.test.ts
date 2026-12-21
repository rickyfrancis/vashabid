import { expect, test } from 'vitest'

import { gradingCriteriaText } from '@/features/exam-area/writing/instructions'
import { letterInstructions, situationsInstructions } from './instructions'

test("the letter brief carries the grader's own criteria, not a copy of them", () => {
  expect(letterInstructions).toContain(gradingCriteriaText)
})

test('the letter brief has the rules of the issue', () => {
  for (const rule of ['100 to 140 words', 'weil', 'deshalb', 'damit', 'B1 and not C1', 'Never plant a mistake', 'Invent first and last names', 'published practice material', 'at least 16 of 20 points', 'B1-good']) {
    expect(letterInstructions).toContain(rule)
  }
})

test('both briefs are generic: no task, no name, no exam content of anyone', () => {
  for (const brief of [letterInstructions, situationsInstructions]) {
    expect(brief).not.toMatch(/@|https?:|\d{4}-\d{2}-\d{2}/)
  }
})

test('both briefs give the letter length of the format, 100 to 140 words, and no other', () => {
  expect(situationsInstructions).toContain('100 to 140 words')
  for (const brief of [letterInstructions, situationsInstructions]) expect(brief).not.toContain('80 to 120')
})

test('both briefs forbid a weekday and a date together, and the example gives only a weekday', () => {
  for (const brief of [letterInstructions, situationsInstructions]) {
    expect(brief).toContain('Give either a weekday or a date (with a month), never both together for the same day.')
  }
  expect(letterInstructions).toContain('am Samstag ab 19 Uhr')
  expect(letterInstructions).not.toMatch(/Samstag, den \d/)
})

test('the situations brief follows the numbers of each register that the request gives, and keeps the spread over topics', () => {
  expect(situationsInstructions).toMatch(/"registers"/)
  expect(situationsInstructions).toContain('exactly')
  expect(situationsInstructions).toContain('over the exam topics')
  expect(situationsInstructions).not.toContain('over the three registers')
})

test('the letter brief says how simple the notes are, and what names to invent', () => {
  expect(letterInstructions).toContain('The German of whyB1 and criteria is simple German (A2 to B1) that a learner can read; the English is plain.')
  expect(letterInstructions).toContain('Invent first and last names of the kind people living in Germany have, many origins; never famous names.')
})
