import { describe, expect, test } from 'vitest'

import { parseExamProfile } from './profile-input'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

describe('the exam date and the minutes a day, as typed in (#136)', () => {
  test('are taken as they are', () => {
    expect(parseExamProfile(form({ examDate: '2030-06-02', focus: 'on', minutesPerDay: '90' }))).toEqual({
      profile: { examDate: '2030-06-02', focus: true, minutesPerDay: 90 },
    })
  })

  test('can be left empty', () => {
    expect(parseExamProfile(form({ examDate: '', minutesPerDay: ' ' }))).toEqual({
      profile: { examDate: null, focus: false, minutesPerDay: null },
    })
  })

  test.each(['2030-02-30', '02.06.2030', '2030-6-2', 'soon', '1999-12-31', '2101-01-01', '2030-06-02T10:00:00Z'])('refuses the date %s', (examDate) => {
    expect(parseExamProfile(form({ examDate, minutesPerDay: '' }))).toEqual({ errors: { examDate: true } })
  })

  test.each(['9', '601', '30.5', '-20', 'an hour', '1e2', 'NaN'])('refuses %s minutes', (minutesPerDay) => {
    expect(parseExamProfile(form({ examDate: '', minutesPerDay }))).toEqual({ errors: { minutesPerDay: true } })
  })

  test.each(['10', '600'])('takes %s minutes', (minutesPerDay) => {
    expect(parseExamProfile(form({ examDate: '', minutesPerDay }))).toMatchObject({ profile: { minutesPerDay: Number(minutesPerDay) } })
  })

  test('minutes can be written in Bangla digits', () => {
    expect(parseExamProfile(form({ examDate: '', minutesPerDay: '৯০' }))).toMatchObject({ profile: { minutesPerDay: 90 } })
    expect(parseExamProfile(form({ examDate: '', minutesPerDay: '৯' }))).toEqual({ errors: { minutesPerDay: true } })
  })
})
