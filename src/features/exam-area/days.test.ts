import { describe, expect, test } from 'vitest'

import { daysLeft, endOfSiteDay, siteDay, startOfSiteDay } from './days'

describe('the day it is where the exam is', () => {
  test.each([
    ['in winter, an hour before UTC ends its day', '2026-01-10T23:00:00Z', '2026-01-11'],
    ['in winter, just before midnight', '2026-01-10T22:59:59Z', '2026-01-10'],
    ['in summer, two hours before', '2026-07-10T22:00:00Z', '2026-07-11'],
    ['in summer, just before midnight', '2026-07-10T21:59:59Z', '2026-07-10'],
    ['the night the clocks go forward', '2026-03-28T23:30:00Z', '2026-03-29'],
    ['the night the clocks go back', '2026-10-24T22:30:00Z', '2026-10-25'],
    ['the end of that day, which has 25 hours', '2026-10-25T22:59:59Z', '2026-10-25'],
  ])('%s', (_when, now, day) => {
    expect(siteDay(new Date(now))).toBe(day)
  })
})

describe('the days left until the exam', () => {
  test.each([
    ['tomorrow', '2026-06-02', '2026-06-01T12:00:00Z', 1],
    ['tomorrow, a minute before midnight', '2026-06-02', '2026-06-01T21:59:00Z', 1],
    ['the day itself, a minute after midnight', '2026-06-02', '2026-06-01T22:00:00Z', 0],
    ['the day itself, late in the evening', '2026-06-02', '2026-06-02T21:59:00Z', 0],
    ['the day after', '2026-06-02', '2026-06-02T22:00:00Z', -1],
    ['over the change to summer time', '2026-03-30', '2026-03-28T12:00:00Z', 2],
    ['over the change to winter time', '2026-10-26', '2026-10-24T12:00:00Z', 2],
    ['over a leap day and a year', '2028-03-01', '2027-03-01T12:00:00Z', 366],
  ])('%s', (_when, exam, now, left) => {
    expect(daysLeft(exam, new Date(now))).toBe(left)
  })
})

test.each([
  ['in winter', '2026-01-10', '2026-01-10T22:59:59.999Z'],
  ['in summer', '2026-07-10', '2026-07-10T21:59:59.999Z'],
  ['on the day the clocks go forward', '2026-03-29', '2026-03-29T21:59:59.999Z'],
  ['on the day the clocks go back', '2026-10-25', '2026-10-25T22:59:59.999Z'],
])('the last moment of a day %s', (_when, day, end) => {
  expect(endOfSiteDay(day).toISOString()).toBe(end)
  expect(siteDay(endOfSiteDay(day))).toBe(day)
})

test('a day in Germany begins at its midnight there, one hour before UTC’s in winter, two in summer', () => {
  expect(startOfSiteDay('2026-12-18').toISOString()).toBe('2026-12-17T23:00:00.000Z')
  expect(startOfSiteDay('2026-07-01').toISOString()).toBe('2026-06-30T22:00:00.000Z')
})
