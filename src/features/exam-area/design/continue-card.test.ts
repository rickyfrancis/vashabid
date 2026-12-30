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

describe('Continue with an open answer sheet (#259): the latest begun comes first', () => {
  const sheet = { handedIn: false, id: 9, parts: ['hoeren-1' as const, 'hoeren-2' as const], test: { address: 'Musterbuch', id: 1, name: 'Modelltest 3', prepared: false, source: 'book' as const, videoId: null } }
  const read = (attempt: number) => ({ open: [{ answered: 3, attempt, part: 'lesen-2' as const, total: 5 }] })

  test('is the sheet where nothing else is open, with its test, parts and area', () => {
    expect(continueOf({ listening: none, mock: null, reading: none, sheet })).toEqual({
      answered: 0,
      area: 'hoeren',
      href: '/exams/dtz-b1/practise/sheets/9',
      part: null,
      sheet: { handedIn: false, name: 'Modelltest 3', parts: ['hoeren-1', 'hoeren-2'] },
      total: 0,
    })
    expect(continueOf({ listening: none, mock: null, reading: none, sheet: { ...sheet, parts: ['hoeren-1', 'lesen-4'] } })!.area).toBeNull()
  })

  test('says that it has Schreiben (#260)', () => {
    expect(continueOf({ listening: none, mock: null, reading: none, sheet: { ...sheet, letter: true, parts: [] } })!.sheet).toMatchObject({ letter: true, parts: [] })
  })

  test('is the sheet where it was begun after the open task, else the task', () => {
    expect(continueOf({ listening: none, mock: null, reading: read(8), sheet })!.href).toBe('/exams/dtz-b1/practise/sheets/9')
    expect(continueOf({ listening: none, mock: null, reading: read(10), sheet })!.href).toBe('/exams/dtz-b1/practise/reading/attempt/10')
  })

  test('is compared with the latest begun of all open tasks, not with the one the card would show', () => {
    const open = (...attempts: number[]) => ({ open: attempts.map((attempt) => ({ answered: 0, attempt, part: 'lesen-2' as const, total: 5 })) })
    // Without the sheet the card offers reading task 5; one begun after the sheet keeps it that way.
    expect(continueOf({ listening: none, mock: null, reading: open(5, 40), sheet: { ...sheet, id: 20 } })!.href).toBe('/exams/dtz-b1/practise/reading/attempt/5')
    expect(continueOf({ listening: open(30), mock: null, reading: open(5), sheet: { ...sheet, id: 20 } })!.href).toBe('/exams/dtz-b1/practise/reading/attempt/5')
    expect(continueOf({ listening: open(12), mock: null, reading: open(5), sheet: { ...sheet, id: 20 } })!.href).toBe('/exams/dtz-b1/practise/sheets/20')
  })

  test('is still the open mock exam first', () => {
    expect(continueOf({ listening: none, mock: 2, reading: none, sheet })!.href).toBe('/exams/dtz-b1/mock/2')
  })
})
