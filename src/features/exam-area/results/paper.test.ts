import { describe, expect, test } from 'vitest'

import { paperResult, parsePaper } from './paper'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries({ day: '2026-06-01', 'hoeren-lesen': '', name: '', schreiben: '', sprechen: '', ...fields })) data.set(name, value)
  return data
}
const points = (hoerenLesen: null | number, schreiben: null | number, sprechen: null | number) => ({ 'hoeren-lesen': hoerenLesen, schreiben, sprechen })
const today = '2026-06-10'

describe('the points of a practice exam on paper, as typed in (#136)', () => {
  test('are taken with the day and a name', () => {
    expect(parsePaper(form({ 'hoeren-lesen': '33', name: ' Übungssatz 1 ', schreiben: '15', sprechen: '74.5' }), today)).toEqual({
      paper: { day: '2026-06-01', name: 'Übungssatz 1', points: points(33, 15, 74.5) },
    })
  })

  test('a part that was not done stays empty, and is not 0', () => {
    expect(parsePaper(form({ 'hoeren-lesen': '0', sprechen: ' ' }), today)).toEqual({ paper: { day: '2026-06-01', name: null, points: points(0, null, null) } })
  })

  test('a half point can be written with a comma', () => {
    expect(parsePaper(form({ sprechen: '74,5' }), today)).toMatchObject({ paper: { points: points(null, null, 74.5) } })
  })

  test('points can be written in Bangla digits', () => {
    expect(parsePaper(form({ 'hoeren-lesen': '৩৩', sprechen: '৭৪.৫' }), today)).toMatchObject({ paper: { points: points(33, null, 74.5) } })
    expect(parsePaper(form({ 'hoeren-lesen': '৪৬' }), today)).toEqual({ errors: { 'hoeren-lesen': true } })
  })

  test.each([
    ['hoeren-lesen', '46'],
    ['hoeren-lesen', '32.5'],
    ['schreiben', '21'],
    ['schreiben', '14,5'],
    ['sprechen', '100.5'],
    ['sprechen', '74.2'],
    ['sprechen', '-1'],
    ['sprechen', 'good'],
    ['sprechen', '1e1'],
    ['sprechen', '1.000'],
  ])('%s refuses %s', (area, value) => {
    expect(parsePaper(form({ [area]: value }), today)).toEqual({ errors: { [area]: true } })
  })

  test('nothing at all is no practice exam', () => {
    expect(parsePaper(form({}), today)).toEqual({ errors: { points: true } })
  })

  test.each(['', '2026-06-11', '2026-02-30', 'today'])('refuses the day "%s": it has to be one, and not in the future', (day) => {
    expect(parsePaper(form({ day, schreiben: '10' }), today)).toEqual({ errors: { day: true } })
  })

  test('refuses a name that is too long', () => {
    expect(parsePaper(form({ name: 'x'.repeat(81), schreiben: '10' }), today)).toEqual({ errors: { name: true } })
  })
})

describe('the result of a practice exam', () => {
  test('is the level of each area, with the points that are missing for the next one, and the overall result', () => {
    expect(paperResult(points(30, 6, 80))).toEqual({
      areas: {
        'hoeren-lesen': { level: 'A2', max: 45, missing: { level: 'B1', points: 3 }, points: 30 },
        schreiben: { level: 'below-A2', max: 20, missing: { level: 'A2', points: 1 }, points: 6 },
        sprechen: { level: 'B1', max: 100, missing: null, points: 80 },
      },
      missingForB1: [
        { area: 'hoeren-lesen', level: 'B1', points: 3 },
        { area: 'schreiben', level: 'A2', points: 1 },
      ],
      overall: 'A2',
    })
  })

  test('B1 misses nothing', () => {
    expect(paperResult(points(33, 7, 75))).toMatchObject({ missingForB1: [], overall: 'B1' })
  })

  test.each([
    // Sprechen must be B1; then one of the others, the nearer one, when the remaining one has A2.
    ['only Sprechen', points(33, 10, 74.5), [['sprechen', 'B1', 0.5]]],
    ['the nearer of the two written ones', points(32, 8, 75), [['hoeren-lesen', 'B1', 1]]],
    ['the other one when that is nearer', points(21, 14, 75), [['schreiben', 'B1', 1]]],
    // 33 of 45 and 7 of 20 are less than 20 of 45 and 15 of 20.
    ['everything from zero', points(0, 0, 0), [['hoeren-lesen', 'B1', 33], ['schreiben', 'A2', 7], ['sprechen', 'B1', 75]]],
  ])('what is missing for B1 is the shortest way there: %s', (_what, typed, missing) => {
    expect(paperResult(typed).missingForB1?.map(({ area, level, points: left }) => [area, level, left])).toEqual(missing)
  })

  test('without one part there are levels, but no overall result', () => {
    expect(paperResult(points(45, null, 100))).toEqual({
      areas: {
        'hoeren-lesen': { level: 'B1', max: 45, missing: null, points: 45 },
        schreiben: null,
        sprechen: { level: 'B1', max: 100, missing: null, points: 100 },
      },
      missingForB1: null,
      overall: null,
    })
  })
})
