import { expect, test } from 'vitest'

import { studyPlans } from './settings'

test('writes with the most capable priced model at high effort and room for a long letter, ', () => {
  expect(studyPlans({})).toEqual({
    situations: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
    writing: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
  })
})

test('takes another model for each step from the settings, if its price is known', () => {
  expect(studyPlans({ STUDY_MODEL_SITUATIONS: 'claude-sonnet-5-5', STUDY_MODEL_WRITING: ' claude-opus-5-5 ' })).toEqual({
    situations: { effort: 'high', maxTokens: 32_000, model: 'claude-sonnet-5-5' },
    writing: { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' },
  })
})

test('refuses a model without a price, and names the setting but not the value', () => {
  expect(() => studyPlans({ STUDY_MODEL_WRITING: 'claude-unknown' })).toThrow(/STUDY_MODEL_WRITING.*claude-opus-5-5/)
  expect(() => studyPlans({ STUDY_MODEL_WRITING: 'claude-unknown' })).not.toThrow(/claude-unknown/)
})

test('has no setting for the gate: it grades as the site does, whatever the environment says', () => {
  expect(Object.keys(studyPlans({ STUDY_MODEL_GATE: 'claude-sonnet-5-5' }))).toEqual(['situations', 'writing'])
})
