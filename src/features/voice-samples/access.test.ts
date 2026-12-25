import { expect, test } from 'vitest'

import type { SessionUser } from '@/features/auth/types'
import { mayRecordVoiceSamples } from './access'

const user = (facts: Partial<SessionUser>): SessionUser => ({
  accountStatus: 'active',
  addressConfirmed: true,
  displayName: 'Anna',
  email: 'anna@example.com',
  exams: [],
  features: [],
  startPage: 'home',
  id: 1,
  role: 'learner',
  supportMode: 'en',
  uiLocale: 'en',
  ...facts,
})

test('voice samples are for accounts with the exam feature, and for nobody else, admins neither', () => {
  expect(mayRecordVoiceSamples(user({ exams: ['dtz-b1'] }))).toBe(true)
  expect(mayRecordVoiceSamples(user({}))).toBe(false)
  expect(mayRecordVoiceSamples(user({ features: ['ai'] }))).toBe(false)
  expect(mayRecordVoiceSamples(user({ role: 'admin' }))).toBe(false)
})
