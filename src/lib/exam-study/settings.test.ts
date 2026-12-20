import { expect, test } from 'vitest'

import { studyPlans } from './settings'

test('writes with the most capable priced model at high effort and room for a long letter, and grades as the site does', () => {
  expect(studyPlans({})).toEqual({
    gate: undefined,
    situations: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
    writing: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
  })
})

test('takes another model for each step from the settings, if its price is known', () => {
  expect(studyPlans({ STUDY_MODEL_GATE: 'claude-sonnet-5-5', STUDY_MODEL_SITUATIONS: 'claude-sonnet-5-5', STUDY_MODEL_WRITING: ' claude-opus-5-5 ' })).toEqual({
    gate: { model: 'claude-sonnet-5-5' },
    situations: { effort: 'high', maxTokens: 32_000, model: 'claude-sonnet-5-5' },
    writing: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
  })
})

test('refuses a model without a price, and names the setting but not the value', () => {
  expect(() => studyPlans({ STUDY_MODEL_WRITING: 'claude-unknown' })).toThrow(/STUDY_MODEL_WRITING.*claude-opus-5-5/)
  expect(() => studyPlans({ STUDY_MODEL_WRITING: 'claude-unknown' })).not.toThrow(/claude-unknown/)
})
