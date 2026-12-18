import { describe, expect, test } from 'vitest'

import { ExamProfiles } from '../../../../collections/ExamProfiles'
import { weeklyEmailJobOn } from './job'

describe('who switches the weekly email (#161)', () => {
  test('only the learner: in the admin panel it is shown, never changed', () => {
    const fields = ExamProfiles.fields.flatMap((field) => ('fields' in field ? field.fields : [field]))
    const weeklyEmail = fields.find((field) => 'name' in field && field.name === 'weeklyEmail')
    expect((weeklyEmail?.admin as { readOnly?: boolean } | undefined)?.readOnly).toBe(true)
  })

  test('the hourly job runs only where `WEEKLY_EMAIL_JOB=true`: not on a copy of the site, nor in development', () => {
    expect(weeklyEmailJobOn({ WEEKLY_EMAIL_JOB: 'true' })).toBe(true)
    for (const value of [undefined, '', 'false', '1', 'TRUE', 'yes']) expect(weeklyEmailJobOn({ WEEKLY_EMAIL_JOB: value })).toBe(false)
  })
})
