import { describe, expect, test } from 'vitest'

import { continueOf } from './continue-card'

const none = { open: [] }

describe('Continue (#174): the unfinished task on top of Today', () => {
  test('is nothing where nothing is begun', () => {
    expect(continueOf({ listening: none, mock: null, reading: none })).toBeNull()
  })

  test('is the open reading attempt, with its part and area', () => {
    expect(continueOf({ listening: none, mock: null, reading: { open: [{ attempt: 7, part: 'lesen-2' }] } })).toEqual({
      area: 'lesen',
      href: '/exam/practise/reading/attempt/7',
      part: 'lesen-2',
    })
  })

  test('is the open listening attempt where nothing is read', () => {
    expect(continueOf({ listening: { open: [{ attempt: 3, part: 'hoeren-1' }] }, mock: null, reading: none })).toEqual({
      area: 'hoeren',
      href: '/exam/practise/listening/attempt/3',
      part: 'hoeren-1',
    })
  })

  test('is the open mock exam before the rest: it is under exam conditions', () => {
    expect(continueOf({ listening: { open: [{ attempt: 3, part: 'hoeren-1' }] }, mock: 12, reading: { open: [{ attempt: 7, part: 'lesen-2' }] } })).toEqual({
      area: null,
      href: '/exam/mock/12',
      part: null,
    })
  })
})
