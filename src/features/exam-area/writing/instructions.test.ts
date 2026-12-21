import { createHash } from 'node:crypto'

import { expect, test } from 'vitest'

import { gradingCriteriaText, gradingInstructions } from './instructions'

test('the grading instructions are the ones that were calibrated, word for word', () => {
  // Change the instructions on purpose: raise GRADING_VERSION, calibrate again, then put the new hash here.
  expect(createHash('sha256').update(gradingInstructions).digest('hex')).toBe('46940395b4dc4f98bf7581a97d2c5fae5e544b966bb5c249a5012039309577fe')
})

test('the four criteria with their levels are shared as text, and are part of the instructions', () => {
  expect(gradingCriteriaText).toMatch(/^task: how many of the four points/)
  expect(gradingCriteriaText).toMatch(/- none: too few words to say anything\.$/)
  expect(gradingInstructions).toContain(gradingCriteriaText)
})
