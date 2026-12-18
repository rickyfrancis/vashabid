import { describe, expect, test } from 'vitest'

import { mockClockWarning } from './clock-settings'

/** The test knobs of mock exams (#151): a server where either is set says so once when it starts. */
describe('the warning about the test knobs of mock exams', () => {
  test('none where neither is set', () => {
    expect(mockClockWarning({})).toBeNull()
    expect(mockClockWarning({ MOCK_CLOCK_FACTOR: '', MOCK_SHORT_FORMS: '' })).toBeNull()
  })

  test('names each that is set, and what it does', () => {
    expect(mockClockWarning({ MOCK_CLOCK_FACTOR: '0.2' })).toBe('MOCK_CLOCK_FACTOR is set: every clock of a mock exam is shortened. It is for tests only.')
    expect(mockClockWarning({ MOCK_SHORT_FORMS: 'true' })).toBe('MOCK_SHORT_FORMS is set: forms that are not whole can be taken as mock exams. It is for tests only.')
    expect(mockClockWarning({ MOCK_CLOCK_FACTOR: '0.5', MOCK_SHORT_FORMS: 'true' })).toMatch(/^MOCK_CLOCK_FACTOR is set.* MOCK_SHORT_FORMS is set/)
  })
})
