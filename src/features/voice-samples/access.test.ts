import { expect, test } from 'vitest'

import type { SessionUser } from '@/features/auth/types'
import { mayRecordVoiceSamples } from './access'

const user = (facts: Partial<SessionUser>): SessionUser => ({
  accountStatus: 'active',
  addressConfirmed: true,
  displayName: 'Anna',
  email: 'anna@example.com',
  features: [],
  id: 1,
  role: 'learner',
  supportMode: 'en',
  uiLocale: 'en',
  ...facts,
})

test('voice samples are for accounts with the exam feature, and for nobody else, admins neither', () => {
  expect(mayRecordVoiceSamples(user({ features: ['exam'] }))).toBe(true)
  expect(mayRecordVoiceSamples(user({}))).toBe(false)
  expect(mayRecordVoiceSamples(user({ features: ['ai'] }))).toBe(false)
  expect(mayRecordVoiceSamples(user({ role: 'admin' }))).toBe(false)
})
