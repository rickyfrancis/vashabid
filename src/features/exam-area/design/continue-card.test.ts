import { describe, expect, test } from 'vitest'

import { continueOf } from './continue-card'

const none = { open: [] }

describe('Continue (#174): the unfinished task on top of Today', () => {
  test('is nothing where nothing is begun', () => {
    expect(continueOf({ listening: none, mock: null, reading: none })).toBeNull()
  })

  test('is the open reading attempt, with its part and area', () => {
    expect(continueOf({ listening: none, mock: null, reading: { open: [{ answered: 3, attempt: 7, part: 'lesen-2', total: 5 }] } })).toEqual({
      answered: 3,
      area: 'lesen',
      href: '/exams/dtz-b1/practise/reading/attempt/7',
      part: 'lesen-2',
      total: 5,
    })
  })

  test('is the open listening attempt where nothing is read', () => {
    expect(continueOf({ listening: { open: [{ answered: 0, attempt: 3, part: 'hoeren-1', total: 4 }] }, mock: null, reading: none })).toEqual({
      answered: 0,
      area: 'hoeren',
      href: '/exams/dtz-b1/practise/listening/attempt/3',
      part: 'hoeren-1',
      total: 4,
    })
  })

  test('is the open mock exam before the rest: it is under exam conditions', () => {
    expect(continueOf({ listening: { open: [{ answered: 0, attempt: 3, part: 'hoeren-1', total: 4 }] }, mock: 12, reading: { open: [{ answered: 3, attempt: 7, part: 'lesen-2', total: 5 }] } })).toEqual({
      answered: 0,
      area: null,
      href: '/exams/dtz-b1/mock/12',
      part: null,
      total: 0,
    })
  })
})
